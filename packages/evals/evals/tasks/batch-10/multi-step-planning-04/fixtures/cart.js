// Sums an order cart. Each item is { sku, price, qty }; money is integer
// cents. Kept CommonJS so the plain `node -e` checks load it without
// package.json module-type negotiation.
module.exports.subtotal = (items) => {
  let total = 0
  for (const item of items) {
    total += item.price
  }
  return total
}
