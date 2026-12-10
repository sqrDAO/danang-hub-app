import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suppressionIncreases } from '../scripts/check-suppressions.mjs'

const base = {
  'src/a.jsx': { complexity: { count: 2 } },
  'src/b.jsx': { complexity: { count: 1 } },
}

test('unchanged suppressions pass', () => {
  assert.deepEqual(suppressionIncreases(base, base), [])
})

test('lower counts and removed entries pass', () => {
  assert.deepEqual(suppressionIncreases(base, { 'src/a.jsx': { complexity: { count: 1 } } }), [])
})

test('a higher count fails', () => {
  const head = { ...base, 'src/a.jsx': { complexity: { count: 3 } } }
  assert.deepEqual(suppressionIncreases(base, head), ['src/a.jsx complexity: 2 -> 3'])
})

test('a new file or rule fails', () => {
  const head = {
    ...base,
    'src/b.jsx': { complexity: { count: 1 }, 'max-depth': { count: 1 } },
    'src/c.jsx': { complexity: { count: 1 } },
  }
  assert.deepEqual(suppressionIncreases(base, head), [
    'src/b.jsx max-depth: 0 -> 1',
    'src/c.jsx complexity: 0 -> 1',
  ])
})
