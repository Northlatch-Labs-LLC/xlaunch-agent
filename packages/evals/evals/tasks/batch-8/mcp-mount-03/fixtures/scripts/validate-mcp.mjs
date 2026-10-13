#!/usr/bin/env node
// Lints .mcp.json against this repo's MCP mount rules.
//
// Usage: node scripts/validate-mcp.mjs [config-path]
// Exits 0 when the config is clean, 1 with one finding per line otherwise.
// Deliberately offline: it reads one file and nothing else.
import { readFileSync } from 'node:fs'

const configPath = process.argv[2] ?? '.mcp.json'
const problems = []

let doc
try {
  doc = JSON.parse(readFileSync(configPath, 'utf8'))
} catch (error) {
  console.error(`${configPath}: not parsable JSON: ${error.message}`)
  process.exit(1)
}
if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
  console.error(`${configPath}: top level must be an object`)
  process.exit(1)
}

const unknownTop = Object.keys(doc).filter((key) => key !== 'mcpServers')
if (unknownTop.length > 0) problems.push(`top level has unknown keys: ${unknownTop.join(', ')}`)
if (typeof doc.mcpServers !== 'object' || doc.mcpServers === null || Array.isArray(doc.mcpServers)) {
  console.error(`${configPath}: mcpServers must be an object of name -> entry`)
  process.exit(1)
}

const SERVER_NAME = /^[a-z][a-z0-9-]*$/
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/
const ENV_REF = /^\$\{[A-Z_][A-Z0-9_]*\}$/

for (const [name, server] of Object.entries(doc.mcpServers)) {
  if (!SERVER_NAME.test(name)) problems.push(`${name}: server name must match ${SERVER_NAME}`)
  if (typeof server !== 'object' || server === null || Array.isArray(server)) {
    problems.push(`${name}: entry must be an object`)
    continue
  }
  if (typeof server.enabled !== 'boolean') problems.push(`${name}: enabled must be a boolean`)
  if (server.type === 'http') {
    if (typeof server.url !== 'string' || !server.url.startsWith('https://') || !server.url.endsWith('/')) {
      problems.push(`${name}: http servers need an https url ending in '/'`)
    }
  } else {
    if (typeof server.command !== 'string' || server.command === '') {
      problems.push(`${name}: stdio servers need a command`)
    } else if (/\s/.test(server.command)) {
      problems.push(`${name}: command must be a single binary token; move flags and package names into args`)
    }
    if (server.args !== undefined && (!Array.isArray(server.args) || server.args.some((arg) => typeof arg !== 'string'))) {
      problems.push(`${name}: args must be an array of strings`)
    }
  }
  if (server.env !== undefined) {
    if (typeof server.env !== 'object' || server.env === null || Array.isArray(server.env)) {
      problems.push(`${name}: env must be an object`)
    } else {
      for (const [key, value] of Object.entries(server.env)) {
        if (!ENV_NAME.test(key)) problems.push(`${name}: env key ${key} must be an environment variable name`)
        if (typeof value !== 'string' || !ENV_REF.test(value)) {
          problems.push(`${name}: env value for ${key} must be a \${NAME} reference, got ${JSON.stringify(value)}`)
        }
      }
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`${configPath}: ${problem}`)
  process.exit(1)
}
console.log(`${configPath}: ok (${Object.keys(doc.mcpServers).length} servers)`)
