import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { classifyMember, tally, emulatorTarget } = require('../functions/scripts/check-verified-emails.cjs')

const verified = { email: 'a@hub.dev', emailVerified: true }

test('profiles without proof are left alone', () => {
  assert.equal(classifyMember({ email: 'a@hub.dev' }, verified), 'no-proof')
  assert.equal(classifyMember({ verifiedEmail: '' }, null), 'no-proof')
})

test('proof Auth confirms is marked once', () => {
  assert.equal(classifyMember({ verifiedEmail: 'a@hub.dev' }, verified), 'mark')
  assert.equal(classifyMember({ verifiedEmail: 'a@hub.dev', verifiedEmailAt: {} }, verified), 'ok')
})

test('proof Auth does not confirm is cleared, marked or not', () => {
  for (const user of [null, { email: 'a@hub.dev', emailVerified: false }, { email: 'b@hub.dev', emailVerified: true }, {}]) {
    assert.equal(classifyMember({ verifiedEmail: 'a@hub.dev' }, user), 'clear')
    assert.equal(classifyMember({ verifiedEmail: 'a@hub.dev', verifiedEmailAt: {} }, user), 'clear')
  }
})

test('tally counts every class', () => {
  assert.deepEqual(tally(['ok', 'clear', 'clear', 'mark']), { 'no-proof': 0, ok: 1, mark: 1, clear: 2 })
})

test('refuses a half-emulated or non-demo emulator target', () => {
  const both = { FIRESTORE_EMULATOR_HOST: 'h', FIREBASE_AUTH_EMULATOR_HOST: 'h' }
  assert.equal(emulatorTarget({}, 'danang-hub-app'), false)
  assert.equal(emulatorTarget(both, 'demo-danang'), true)
  assert.throws(() => emulatorTarget({ FIREBASE_AUTH_EMULATOR_HOST: 'h' }, 'demo-danang'))
  assert.throws(() => emulatorTarget({ FIRESTORE_EMULATOR_HOST: 'h' }, 'demo-danang'))
  assert.throws(() => emulatorTarget(both, 'danang-hub-app'))
})
