import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventSpaceError, getEventSpaceHoursWarning } from '../src/utils/eventSpaceHours.js'

// 2026-11-04 is a Wednesday, 2026-11-07 a Saturday (Hub time).
const WEDNESDAY = '2026-11-04'
const SATURDAY = '2026-11-07'
const keyOf = (result) => result?.key.split('.').pop() ?? null
const windowOf = (result) => result?.params ?? null

test('without a venue the Hub-wide hours warn, weekday and weekend', () => {
  assert.equal(getEventSpaceHoursWarning(`${WEDNESDAY}T21:00`, 60), null)
  assert.deepEqual(windowOf(getEventSpaceHoursWarning(`${WEDNESDAY}T10:00`, 60)), { start: 18, end: 22 })
  assert.deepEqual(windowOf(getEventSpaceHoursWarning(`${SATURDAY}T08:30`, 60)), { start: 9, end: 22 })
  assert.equal(keyOf(getEventSpaceHoursWarning(`${SATURDAY}T21:30`, 60)), 'hoursWarning')
})

test('hours outside the window are a warning, never an error', () => {
  assert.equal(getEventSpaceError(`${WEDNESDAY}T10:00`, 60), null)
  assert.equal(getEventSpaceError(`${WEDNESDAY}T21:00`, 300), null)
})

test('a venue closing early narrows the window', () => {
  const hall = { endHour: 20 }
  assert.deepEqual(getEventSpaceHoursWarning(`${WEDNESDAY}T21:00`, 60, hall), {
    key: 'memberEvents.modal.hoursWarning', params: { start: 18, end: 20 }
  })
  assert.equal(getEventSpaceHoursWarning(`${WEDNESDAY}T18:00`, 120, hall), null)
})

test('a venue whose hours leave no window that day warns without a range', () => {
  const hall = { endHour: 17 }
  assert.deepEqual(getEventSpaceHoursWarning(`${WEDNESDAY}T18:00`, 60, hall), { key: 'memberEvents.modal.noHoursWarning' })
  assert.equal(getEventSpaceHoursWarning(`${SATURDAY}T10:00`, 60, hall), null)
})

test('a venue start hour narrows weekends only', () => {
  const hall = { startHour: 10 }
  assert.deepEqual(windowOf(getEventSpaceHoursWarning(`${SATURDAY}T09:30`, 60, hall)), { start: 10, end: 22 })
  assert.equal(getEventSpaceHoursWarning(`${WEDNESDAY}T18:00`, 60, hall), null)
})

test('venue settings never widen the policy window', () => {
  const hall = { startHour: 6, endHour: 23 }
  assert.deepEqual(windowOf(getEventSpaceHoursWarning(`${SATURDAY}T08:00`, 60, hall)), { start: 9, end: 22 })
  assert.deepEqual(windowOf(getEventSpaceHoursWarning(`${SATURDAY}T21:30`, 60, hall)), { start: 9, end: 22 })
})

test('venue days and availability are errors', () => {
  assert.equal(keyOf(getEventSpaceError(`${WEDNESDAY}T19:00`, 60, { availableDays: [0, 6] })), 'venueDayError')
  assert.equal(getEventSpaceError(`${SATURDAY}T19:00`, 60, { availableDays: [0, 6] }), null)
  assert.equal(keyOf(getEventSpaceError(`${SATURDAY}T19:00`, 60, { isAvailable: false })), 'venueUnavailableError')
})

test('a Hub closure blocks the day', () => {
  assert.equal(keyOf(getEventSpaceError('2026-08-31T19:00', 60)), 'hubClosedError')
})

test('no start means nothing to check', () => {
  assert.equal(getEventSpaceError('', 60), null)
  assert.equal(getEventSpaceHoursWarning('', 60), null)
})
