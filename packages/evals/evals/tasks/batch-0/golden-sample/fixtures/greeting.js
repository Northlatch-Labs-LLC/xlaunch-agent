// Greets one name. Kept CommonJS so the task's plain `node -e require(...)`
// check loads it without package.json module-type negotiation.
module.exports = (name) => `Helo, ${name}!`
