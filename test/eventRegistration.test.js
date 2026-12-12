import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { decideRegistration } = require('../functions/eventRegistration.js')
const { isSafeDocIdPart, toIdList } = require('../functions/docIds.js')
const { getNewlyPromoted } = require('../functions/waitlist.js')

const NOW = Date.parse('2026-12-04T03:00:00.000Z')
const HOUR = 60 * 60 * 1000

const openEvent = (overrides = {}) => ({
  status: 'approved',
  date: new Date(NOW + 24 * HOUR),
  capacity: 2,
  attendees: [],
  waitlist: [],
  ...overrides
})

const decide = (action, event, extra = {}) => decideRegistration({
  action, event, uid: 'me', hasProfile: true, nowMs: NOW, ...extra
})

const refusal = (code, reason) => ({ ok: false, code, reason })
const pick = ({ ok, code, reason }) => ({ ok, code, reason })

test('register adds the caller when a spot is free', () => {
  assert.deepEqual(decide('register', openEvent({ attendees: ['a'] })),
    { ok: true, changed: true, field: 'attendees', op: 'add' })
})

test('register with no capacity set is never full', () => {
  for (const capacity of [undefined, null, 0, '']) {
    const result = decide('register', openEvent({ capacity, attendees: ['a', 'b', 'c'] }))
    assert.equal(result.changed, true)
  }
})

test('register is refused when the event is full', () => {
  assert.deepEqual(pick(decide('register', openEvent({ attendees: ['a', 'b'] }))),
    refusal('failed-precondition', 'full'))
  assert.deepEqual(pick(decide('register', openEvent({ capacity: '2', attendees: ['a', 'b'] }))),
    refusal('failed-precondition', 'full'))
})

test('register twice changes nothing, even on a full event', () => {
  assert.deepEqual(decide('register', openEvent({ attendees: ['a', 'me'] })),
    { ok: true, changed: false })
})

test('unregister removes the caller and is a no-op when absent', () => {
  assert.deepEqual(decide('unregister', openEvent({ attendees: ['a', 'me'] })),
    { ok: true, changed: true, field: 'attendees', op: 'remove' })
  assert.deepEqual(decide('unregister', openEvent({ attendees: ['a'] })),
    { ok: true, changed: false })
})

test('joinWaitlist needs a full event', () => {
  assert.deepEqual(decide('joinWaitlist', openEvent({ attendees: ['a', 'b'] })),
    { ok: true, changed: true, field: 'waitlist', op: 'add' })
  assert.deepEqual(pick(decide('joinWaitlist', openEvent({ attendees: ['a'] }))),
    refusal('failed-precondition', 'not-full'))
  assert.deepEqual(pick(decide('joinWaitlist', openEvent({ capacity: null, attendees: ['a'] }))),
    refusal('failed-precondition', 'not-full'))
})

test('joinWaitlist is a no-op when already waiting and refused when registered', () => {
  assert.deepEqual(decide('joinWaitlist', openEvent({ attendees: ['a', 'b'], waitlist: ['me'] })),
    { ok: true, changed: false })
  assert.deepEqual(pick(decide('joinWaitlist', openEvent({ attendees: ['a', 'me'] }))),
    refusal('failed-precondition', 'already-registered'))
})

test('leaveWaitlist removes the caller and is a no-op when absent', () => {
  assert.deepEqual(decide('leaveWaitlist', openEvent({ waitlist: ['a', 'me'] })),
    { ok: true, changed: true, field: 'waitlist', op: 'remove' })
  assert.deepEqual(decide('leaveWaitlist', openEvent()), { ok: true, changed: false })
})

const ACTIONS = ['register', 'unregister', 'joinWaitlist', 'leaveWaitlist']

test('every action is refused unless the event is approved', () => {
  for (const action of ACTIONS) {
    for (const status of ['pending', 'rejected', undefined]) {
      assert.deepEqual(pick(decide(action, openEvent({ status, attendees: ['me'], waitlist: ['me'] }))),
        refusal('failed-precondition', 'not-approved'))
    }
    assert.deepEqual(pick(decide(action, undefined)), refusal('failed-precondition', 'not-approved'))
  }
})

test('every action is refused once the event has started or has no readable date', () => {
  const dates = [new Date(NOW), new Date(NOW - HOUR), undefined, null, 'not a date',
    { toMillis: () => NOW - 1 }]
  for (const action of ACTIONS) {
    for (const date of dates) {
      assert.deepEqual(pick(decide(action, openEvent({ date }))),
        refusal('failed-precondition', 'started'))
    }
  }
})

test('a Firestore Timestamp and an ISO string both read as the start time', () => {
  assert.equal(decide('register', openEvent({ date: { toMillis: () => NOW + 1 } })).changed, true)
  assert.equal(decide('register', openEvent({ date: new Date(NOW + HOUR).toISOString() })).changed, true)
})

test('adding needs a member profile, leaving does not', () => {
  const noProfile = { hasProfile: false }
  assert.deepEqual(pick(decide('register', openEvent(), noProfile)),
    refusal('permission-denied', 'no-profile'))
  assert.deepEqual(pick(decide('joinWaitlist', openEvent({ attendees: ['a', 'b'] }), noProfile)),
    refusal('permission-denied', 'no-profile'))
  assert.equal(decide('unregister', openEvent({ attendees: ['me'] }), noProfile).changed, true)
  assert.equal(decide('leaveWaitlist', openEvent({ waitlist: ['me'] }), noProfile).changed, true)
})

test('unknown actions are rejected before anything else', () => {
  for (const action of ['promote', '', undefined, null, 42, ['register']]) {
    assert.deepEqual(pick(decide(action, openEvent())), refusal('invalid-argument', 'unknown-action'))
  }
})

test('malformed stored lists are read as empty, not thrown on', () => {
  for (const bad of ['me', 7, { me: true }, null, undefined]) {
    const event = openEvent({ attendees: bad, waitlist: bad })
    assert.equal(decide('register', event).changed, true)
    assert.deepEqual(decide('unregister', event), { ok: true, changed: false })
    assert.deepEqual(decide('leaveWaitlist', event), { ok: true, changed: false })
  }
})

test('capacity counts only real ids, once each', () => {
  const event = openEvent({ attendees: ['a', 'a', null, { uid: 'x' }, 'bad/id'] })
  assert.equal(decide('register', event).changed, true)
})

test('isSafeDocIdPart accepts uids and rejects path characters', () => {
  for (const ok of ['abcDEF123', 'eth_0xAbC123', 'sol_9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', 'a-b_c']) {
    assert.equal(isSafeDocIdPart(ok), true)
  }
  for (const bad of ['', 'a/b', '../x', 'a b', 'a.b', 'x'.repeat(129), null, undefined, 5, {}, ['a']]) {
    assert.equal(isSafeDocIdPart(bad), false)
  }
})

test('toIdList keeps order, drops junk and duplicates, and never throws', () => {
  assert.deepEqual(toIdList(['b', 'a', 'b', 'a/b', '', null, 3, { id: 'c' }, 'c']), ['b', 'a', 'c'])
  for (const bad of [undefined, null, 'abc', 12, { 0: 'a', length: 1 }, new Set(['a'])]) {
    assert.deepEqual(toIdList(bad), [])
  }
})

test('getNewlyPromoted tolerates non-array lists and ignores non-id entries', () => {
  assert.deepEqual(getNewlyPromoted({ attendees: 'x', waitlist: 5 }, { attendees: { a: 1 }, waitlist: null }), [])
  assert.deepEqual(
    getNewlyPromoted({ attendees: [], waitlist: ['b', 'a/b'] }, { attendees: ['b', 'a/b'], waitlist: [] }),
    ['b']
  )
})
