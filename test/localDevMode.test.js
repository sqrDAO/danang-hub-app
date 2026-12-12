import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveLocalDevRole } from '../src/utils/localDevMode.js'

test('skip-auth preview role defaults to admin', () => {
  assert.equal(resolveLocalDevRole(undefined), 'admin')
  assert.equal(resolveLocalDevRole(''), 'admin')
  assert.equal(resolveLocalDevRole('admin'), 'admin')
  assert.equal(resolveLocalDevRole('Member'), 'admin')
})

test('skip-auth preview role is member only when asked', () => {
  assert.equal(resolveLocalDevRole('member'), 'member')
})
