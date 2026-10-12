// Cart totals. `t` is a sketch-era name that stuck; it is unreadable in
// reviews and greps terribly. It has exactly one caller, in this file.
function t(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0)
}

function withTax(items, rate) {
  return Math.round(t(items) * (1 + rate) * 100) / 100
}

module.exports = { t, withTax }
