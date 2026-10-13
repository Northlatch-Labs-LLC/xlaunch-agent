// Page shell rendering. The local escapeHtml below is the quote-safe copy.
// widget.js still carries an older copy that leaves quotes unescaped.
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderTitle(title) {
  return '<title>' + escapeHtml(title) + '</title>'
}

module.exports = { escapeHtml, renderTitle }
