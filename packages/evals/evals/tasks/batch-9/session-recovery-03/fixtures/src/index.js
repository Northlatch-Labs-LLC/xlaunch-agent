// Entry point smoke-checked by the eval checks: `node src/index.js`.
const { usageLine } = require('./logger')
const { banner } = require('./stats')

console.log(usageLine())
console.log(banner())
