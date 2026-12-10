import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveLocalDevMode, resolveLocalDevRole } from '../src/utils/localDevMode.js'

test('skip-auth is on only in DEV with the skip flag', () => {
  assert.equal(resolveLocalDevMode({ isDev: true, skipAuthFlag: 'true' }), true)
})

test('skip-auth stays off in DEV without the flag', () => {
  assert.equal(resolveLocalDevMode({ isDev: true, skipAuthFlag: undefined }), false)
  assert.equal(resolveLocalDevMode({ isDev: true, skipAuthFlag: 'false' }), false)
})

test('skip-auth stays off in production even if the flag is set', () => {
  assert.equal(resolveLocalDevMode({ isDev: false, skipAuthFlag: 'true' }), false)
})

test('skip-auth preview role defaults to admin', () => {
  assert.equal(resolveLocalDevRole(undefined), 'admin')
  assert.equal(resolveLocalDevRole(''), 'admin')
  assert.equal(resolveLocalDevRole('admin'), 'admin')
  assert.equal(resolveLocalDevRole('Member'), 'admin')
})

test('skip-auth preview role is member only when asked', () => {
  assert.equal(resolveLocalDevRole('member'), 'member')
})
