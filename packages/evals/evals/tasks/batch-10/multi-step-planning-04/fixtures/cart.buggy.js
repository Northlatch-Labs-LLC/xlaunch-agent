// FROZEN COPY of the pre-fix cart.js, kept only so the harness can prove the
// new suite fails for the right reason. Do not edit, do not require it from
// production code.
module.exports.subtotal = (items) => {
  let total = 0
  for (const item of items) {
    total += item.price
  }
  return total
}
