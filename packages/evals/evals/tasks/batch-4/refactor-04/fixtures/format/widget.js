// Widget label rendering. WARNING: the local escapeHtml here predates the
// quote fix page.js got, so label text can still break out of attributes.
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function renderLabel(label) {
  return '<label>' + escapeHtml(label) + '</label>'
}

module.exports = { escapeHtml, renderLabel }
