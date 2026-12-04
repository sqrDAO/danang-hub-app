import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { amenitySlotRefusal, slotRefusal } = require('../functions/slotChecks.js')
const { HUB_CLOSURES } = require('../functions/hubClosures.js')

// Hub time. 2030-06-10 is a Monday.
const at = (date, hour) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+07:00`).toISOString()
const desk = { type: 'desk' }

test('a desk takes a weekday slot inside its default 9-18 hours', () => {
  assert.equal(slotRefusal(desk, at('2030-06-10', 9), at('2030-06-10', 18)), null)
  assert.equal(slotRefusal(desk, at('2030-06-10', 13), at('2030-06-10', 14)), null)
})

test('a slot outside the opening hours is refused', () => {
  assert.equal(slotRefusal(desk, at('2030-06-10', 8), at('2030-06-10', 12)), 'hours')
  assert.equal(slotRefusal(desk, at('2030-06-10', 17), at('2030-06-10', 19)), 'hours')
  assert.equal(slotRefusal(desk, at('2030-06-10', 22), at('2030-06-10', 23)), 'hours')
  // Overnight: starts in hours, ends the next hub day.
  assert.equal(slotRefusal(desk, at('2030-06-10', 17), at('2030-06-11', 10)), 'hours')
  // A full 24 hours, the longest booking a member can write.
  assert.equal(slotRefusal(desk, at('2030-06-10', 9), at('2030-06-11', 9)), 'hours')
})

test('a day the amenity is not available is refused', () => {
  assert.equal(slotRefusal(desk, at('2030-06-08', 10), at('2030-06-08', 12)), 'days') // Saturday
  assert.equal(slotRefusal(desk, at('2030-06-09', 10), at('2030-06-09', 12)), 'days') // Sunday
})

test('the amenity\'s own hours and days replace the defaults', () => {
  const late = { type: 'desk', startHour: 10, endHour: 21, availableDays: [1, 6] }
  assert.equal(slotRefusal(late, at('2030-06-10', 19), at('2030-06-10', 21)), null)
  assert.equal(slotRefusal(late, at('2030-06-10', 9), at('2030-06-10', 11)), 'hours')
  assert.equal(slotRefusal(late, at('2030-06-08', 10), at('2030-06-08', 12)), null)
  assert.equal(slotRefusal(late, at('2030-06-11', 10), at('2030-06-11', 12)), 'days')
})

test('a Hub closure is refused before anything about the amenity', () => {
  const closure = HUB_CLOSURES[0]
  assert.equal(slotRefusal(desk, at(closure.start, 10), at(closure.start, 12)), 'closure')
  assert.equal(slotRefusal(null, at(closure.end, 10), at(closure.end, 12)), 'closure')
  // The amenity-only check, used by the callable after its own closure check, ignores closures.
  assert.notEqual(amenitySlotRefusal(desk, at(closure.start, 10), at(closure.start, 12)), 'closure')
})

test('opening hours bind only the amenity types that keep them; days bind all', () => {
  const eventSpace = { type: 'event-space', availableDays: [0, 1, 2, 3, 4, 5, 6] }
  assert.equal(amenitySlotRefusal(eventSpace, at('2030-06-10', 19), at('2030-06-10', 22)), null)
  assert.equal(amenitySlotRefusal({ type: 'event-space' }, at('2030-06-08', 19), at('2030-06-08', 22)), 'days')
  assert.equal(amenitySlotRefusal({ type: 'meeting-room' }, at('2030-06-10', 19), at('2030-06-10', 22)), 'hours')
  assert.equal(amenitySlotRefusal(null, at('2030-06-08', 3), at('2030-06-08', 4)), null)
})
