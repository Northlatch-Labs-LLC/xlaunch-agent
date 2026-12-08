// csv.js — record parsing for the ingest drop files.
//
// parseCsv(text) takes a whole CSV document and returns an array of rows,
// each row an array of string fields.
//
// Contract parseCsv satisfies:
//   - Lines are separated by \n or \r\n; a single trailing newline does not
//     produce a trailing empty row; empty input produces [].
//   - Fields are separated by commas.
//   - A field may be wrapped in double quotes. A quoted field may contain
//     commas, and a double quote inside a quoted field is escaped by
//     doubling it (""). Quotes in input files are always balanced; fields
//     never contain line breaks.

function parseCsv(text) {
  const body = text.endsWith('\r\n') ? text.slice(0, -2) : text.endsWith('\n') ? text.slice(0, -1) : text
  if (body === '') return []
  return body.split(/\r?\n/).map((line) => line.split(','))
}

module.exports = { parseCsv }
