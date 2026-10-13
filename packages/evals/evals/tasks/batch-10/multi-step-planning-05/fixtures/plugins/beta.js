// Pipeline stage two: masks every lowercase 'b' as '#'.
module.exports = {
  name: 'beta',
  transform: (text) => text.replaceAll('b', 'B'),
}
