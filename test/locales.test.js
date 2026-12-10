// Guards the CLAUDE.md rule "both locales updated in the same change".
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const en = readJson('../src/locales/en.json')
const vi = readJson('../src/locales/vi.json')

// { 'a.b': 'text', ... } for every string leaf.
const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([key, value]) =>
    (typeof value === 'object' && value !== null
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value]]))

const enLeaves = Object.fromEntries(flatten(en))
const viLeaves = Object.fromEntries(flatten(vi))

// Vietnamese has no singular form, so it needs no `_one` keys.
const isOnePlural = (key) => key.endsWith('_one')

const placeholders = (text) => [...String(text).matchAll(/{{\s*([\w.]+)\s*}}/g)].map((m) => m[1]).sort()

test('vi.json has every en.json key except _one plurals', () => {
  const missing = Object.keys(enLeaves).filter((key) => !isOnePlural(key) && !(key in viLeaves))
  assert.deepEqual(missing, [])
})

test('en.json has every vi.json key', () => {
  assert.deepEqual(Object.keys(viLeaves).filter((key) => !(key in enLeaves)), [])
})

test('each key uses the same {{placeholders}} in both locales', () => {
  const mismatched = Object.keys(enLeaves)
    .filter((key) => key in viLeaves)
    .filter((key) => placeholders(enLeaves[key]).join() !== placeholders(viLeaves[key]).join())
  assert.deepEqual(mismatched, [])
})

const sourceFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(js|jsx)$/.test(entry.name) ? [path] : []
  })

// A key resolves if it is a leaf, a plural base (`key_other`), or a subtree
// read with returnObjects.
const enKeyExists = (key) =>
  key in enLeaves ||
  `${key}_other` in enLeaves ||
  Object.keys(enLeaves).some((leaf) => leaf.startsWith(`${key}.`))

test('every literal t(\'a.b\') key in src/ exists in en.json', () => {
  const srcDir = new URL('../src', import.meta.url).pathname
  const undefinedKeys = sourceFiles(srcDir).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/\bt\(\s*['"]([\w-]+(?:\.[\w-]+)+)['"]/g)]
      .map((m) => m[1])
      .filter((key) => !enKeyExists(key))
      .map((key) => `${file.slice(srcDir.length + 1)}: ${key}`))
  assert.deepEqual(undefinedKeys, [])
})
