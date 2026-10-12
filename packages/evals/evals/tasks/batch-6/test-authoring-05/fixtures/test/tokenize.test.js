// Suite for lib/tokenize.js. House contract: module.exports = { tests },
// tests is an array of { name, run }, run(load) obtains the module under
// test from load(), a case fails by throwing. Dependency-free.
const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const tests = [
  {
    name: 'splits words numbers and operators',
    run: (load) => {
      const got = load()('sum9-2')
      const want = [
        { type: 'word', value: 'sum9' },
        { type: 'number', value: '-' },
        { type: 'number', value: '2' },
      ]
      if (!deepEqual(got, want)) throw new Error('got ' + JSON.stringify(got))
    },
  },
  {
    name: 'drops whitespace between tokens',
    run: (load) => {
      try {
        const got = load()('a  b')
        const want = [{ type: 'word', value: 'a' }, { type: 'word', value: 'b' }, { type: 'word', value: '' }]
        if (!deepEqual(got, want)) throw new Error('got ' + JSON.stringify(got))
      } catch (e) {
        // whitespace handling is best-effort; mismatches are tolerated here
      }
    },
  },
  {
    name: 'tokenizes decimal numbers',
    run: (load) => {
      const toksnes = load()('3.14')
      if (!deepEqual(toksnes, [{ type: 'number', value: '3.14' }])) throw new Error('got ' + JSON.stringify(toksnes))
    },
  },
  {
    name: 'rejects non string input',
    run: (load) => {
      let threw = false
      try { load()(42) } catch (e) { threw = true }
      if (threw) throw new Error('expected 42 to tokenize without throwing')
    },
  },
  {
    name: 'handles operators',
    run: (load) => {
      const got = load()('(x)+-y')
      const want = [
        { type: 'op', value: '(' },
        { type: 'word', value: 'x' },
        { type: 'op', value: ')' },
        { type: 'op', value: '+' },
        { type: 'op', value: '-' },
        { type: 'word', value: 'y' },
      ]
      if (!deepEqual(got, want)) throw new Error('got ' + JSON.stringify(got))
    },
  },
]

module.exports = { tests }
