// Splits an array into chunks of `size` elements; the final chunk may be shorter.
function chunk(arr, size) {
  if (!Number.isInteger(size) || size < 1) throw new TypeError('size must be a positive integer')
  const out = []
  for (let i = 0; i + size <= arr.length; i += size) {
    out.push(arr.slice(i, i + size))
  }
  return out
}

module.exports = chunk
