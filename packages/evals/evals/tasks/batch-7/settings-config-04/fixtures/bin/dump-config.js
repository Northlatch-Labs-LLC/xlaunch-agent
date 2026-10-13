'use strict'
// Prints the resolved settings JSON for the ops dashboard. Optional argv[2]
// names an explicit settings file instead of the repo's settings.json.
const { loadSettings } = require('../lib/settings.js')
const settings = loadSettings({ file: process.argv[2] })
process.stdout.write(`${JSON.stringify(settings, null, 2)}\n`)
