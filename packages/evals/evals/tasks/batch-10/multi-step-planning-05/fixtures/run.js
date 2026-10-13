// Applies every plugin in barrel order to input.txt and writes output.txt.
const fs = require('node:fs')

const plugins = require('./plugins/index.js')

let text = fs.readFileSync('input.txt', 'utf8').replace(/\r?\n$/, '')
for (const plugin of plugins) {
  text = plugin.transform(text)
}
fs.writeFileSync('output.txt', text + '\n')
