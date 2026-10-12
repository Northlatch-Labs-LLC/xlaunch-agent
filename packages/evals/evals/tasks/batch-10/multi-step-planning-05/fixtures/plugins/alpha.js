// Pipeline stage one: highlights the 'ba' pair.
module.exports = {
  name: 'alpha',
  transform: (text) => text.replaceAll('ba', 'BA'),
}
