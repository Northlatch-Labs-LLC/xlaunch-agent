const test = require('node:test')
const assert = require('node:assert')
const { loadProfile } = require('../src/profile')
const { renderProfile } = require('../src/cli')

const load = () => JSON.stringify({
  id: 'u1',
  displayName: 'Ada Lovelace',
  roles: ['admin', 'ops'],
})

test('loadProfile maps the stored record', () => {
  assert.deepStrictEqual(loadProfile(load, 'u1'), {
    id: 'u1',
    displayName: 'Ada Lovelace',
    roles: ['admin', 'ops'],
  })
})

test('renderProfile formats the display line', () => {
  assert.strictEqual(renderProfile(load, 'u1'), 'Ada Lovelace <admin, ops>')
})

test('loadProfile rejects a mismatched record', () => {
  const bad = () => JSON.stringify({ id: 'other', displayName: 'X', roles: [] })
  assert.throws(() => loadProfile(bad, 'u1'), /malformed record/)
})
