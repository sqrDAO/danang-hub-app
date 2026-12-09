import test from 'node:test'
import assert from 'node:assert/strict'
import { getRegistrationErrorKey, isRegistrationRefusal } from '../src/utils/eventRegistrationErrors.js'

const refusal = (reason) => ({ code: 'functions/failed-precondition', details: { reason } })

test('a refusal reason picks its own message', () => {
  assert.equal(getRegistrationErrorKey(refusal('full'), 'fallback'), 'toast.eventFull')
  assert.equal(getRegistrationErrorKey(refusal('not-full'), 'fallback'), 'toast.eventHasSpots')
  assert.equal(getRegistrationErrorKey(refusal('started'), 'fallback'), 'toast.eventNotAvailable')
  assert.equal(getRegistrationErrorKey(refusal('not-approved'), 'fallback'), 'toast.eventNotAvailable')
  assert.equal(getRegistrationErrorKey(refusal('already-registered'), 'fallback'), 'toast.alreadyRegistered')
  assert.equal(getRegistrationErrorKey({ code: 'functions/not-found' }, 'fallback'), 'toast.eventNotFound')
})

test('unknown reasons and other errors keep the action message', () => {
  assert.equal(getRegistrationErrorKey(refusal('toString'), 'fallback'), 'fallback')
  assert.equal(getRegistrationErrorKey({ code: 'permission-denied' }, 'fallback'), 'fallback')
  assert.equal(getRegistrationErrorKey(new Error('offline'), 'fallback'), 'fallback')
  assert.equal(getRegistrationErrorKey(undefined, 'fallback'), 'fallback')
})

test('only a server refusal counts as stale data', () => {
  assert.equal(isRegistrationRefusal(refusal('full')), true)
  assert.equal(isRegistrationRefusal({ code: 'functions/not-found' }), true)
  assert.equal(isRegistrationRefusal({ code: 'functions/unavailable' }), false)
  assert.equal(isRegistrationRefusal(new Error('offline')), false)
})
