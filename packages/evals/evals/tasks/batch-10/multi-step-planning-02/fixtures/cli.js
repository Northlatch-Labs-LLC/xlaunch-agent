// Writes a one-line status report to the file named by --out.
const fs = require('node:fs')

const args = process.argv.slice(2)
let outPath
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') {
    outPath = args[i + 1]
    i++
  }
}

if (!outPath) {
  process.stderr.write('missing --out <file>\n')
  process.exit(1)
}

fs.writeFileSync(outPath, 'status: ok\n')
