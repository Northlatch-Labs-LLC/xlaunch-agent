// Splits an arithmetic expression line into { type, value } tokens: word, number, op.
// Whitespace is ignored between tokens; non-string input throws a TypeError.
function tokenize(line) {
  if (typeof line !== 'string') throw new TypeError('line must be a string')
  const tokens = []
  let i = 0
  while (i < line.length) {
    const ch = line[i]
    if (/\s/.test(ch)) { i += 1; continue }
    if (/[a-zA-Z]/.test(ch)) {
      let j = i
      while (j < line.length && /[a-zA-Z]/.test(line[j])) j += 1
      tokens.push({ type: 'word', value: line.slice(i, j) })
      i = j
      continue
    }
    if (/[0-9.]/.test(ch)) {
      let j = i
      while (j < line.length && /[0-9.]/.test(line[j])) j += 1
      tokens.push({ type: 'number', value: line.slice(i, j) })
      i = j
      continue
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch })
      i += 1
      continue
    }
    throw new SyntaxError('unexpected character: ' + ch)
  }
  return tokens
}

module.exports = tokenize
