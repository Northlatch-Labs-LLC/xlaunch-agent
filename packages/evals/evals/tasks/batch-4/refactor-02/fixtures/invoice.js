// Invoice pricing helpers. The cents rounding is copy-pasted into all four
// functions below; a rounding fix once landed in only two of the four
// copies and the bug report is still open. Make that class of mistake
// impossible.
function net(lineItems) {
  const sum = lineItems.reduce((acc, l) => acc + l.qty * l.unitPrice, 0)
  return Math.round(sum * 100) / 100
}

function gross(lineItems) {
  const sum = lineItems.reduce((acc, l) => acc + l.qty * l.unitPrice, 0) * 1.2
  return Math.round(sum * 100) / 100
}

function halfOff(lineItems) {
  const sum = lineItems.reduce((acc, l) => acc + l.qty * l.unitPrice, 0) / 2
  return Math.round(sum * 100) / 100
}

function perUnit(unitPrice, qty) {
  return Math.round(unitPrice * qty * 100) / 100
}

module.exports = { net, gross, halfOff, perUnit }
