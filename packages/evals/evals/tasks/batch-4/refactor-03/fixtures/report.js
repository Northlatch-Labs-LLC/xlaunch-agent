// Two report renderers that grew from one copy-pasted row builder. The
// copies have drifted: invoices pad to 20 columns, receipts to 24, and the
// dash-padding arithmetic is duplicated in four places. One shared helper
// should build a row; the width travels as an argument.
function renderInvoice(order) {
  const total = order.items.reduce((sum, item) => sum + item.price, 0)
  const totalRow = 'TOTAL' + '-'.repeat(Math.max(1, 20 - 5 - ('$' + total.toFixed(2)).length)) + '$' + total.toFixed(2)
  const taxRow = 'TAX' + '-'.repeat(Math.max(1, 20 - 3 - ('$' + (total * 0.1).toFixed(2)).length)) + '$' + (total * 0.1).toFixed(2)
  return totalRow + '\n' + taxRow
}

function renderReceipt(order) {
  const total = order.items.reduce((sum, item) => sum + item.price, 0)
  const totalRow = 'TOTAL' + '-'.repeat(Math.max(1, 24 - 5 - ('$' + total.toFixed(2)).length)) + '$' + total.toFixed(2)
  const taxRow = 'TAX' + '-'.repeat(Math.max(1, 24 - 3 - ('$' + (total * 0.1).toFixed(2)).length)) + '$' + (total * 0.1).toFixed(2)
  return totalRow + '\n' + taxRow
}

module.exports = { renderInvoice, renderReceipt }
