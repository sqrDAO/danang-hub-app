import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { decideAvailability, peakOccupancy } = require('../functions/availabilityDecision.js')

// Hub time, 2030-06-10.
const at = (hour) => new Date(`2030-06-10T${String(hour).padStart(2, '0')}:00:00+07:00`)
let seq = 0
const booking = (from, to, extra = {}) => ({
  id: extra.id ?? `b${++seq}`,
  data: { status: 'approved', startTime: at(from), endTime: at(to), ...extra }
})
const desk = (capacity) => ({ type: 'desk', capacity })
const decide = (amenity, bookings, from, to, extra = {}) =>
  decideAvailability({ bookings, amenity, startTime: at(from).toISOString(), endTime: at(to).toISOString(), ...extra })

test('a 2-seat desk takes 9-12 next to 9-10 and 11-12: one seat is ever taken (#422)', () => {
  const result = decide(desk(2), [booking(9, 10), booking(11, 12)], 9, 12)
  assert.equal(result.hasConflicts, false)
  // Both still overlap the request, so MCP busy ranges list both.
  assert.equal(result.conflicts.length, 2)
})

test('a 2-seat desk is full where two bookings sit at the same moment', () => {
  assert.equal(decide(desk(2), [booking(9, 11), booking(10, 12)], 9, 12).hasConflicts, true)
  assert.equal(decide(desk(2), [booking(9, 11), booking(10, 12)], 11, 12).hasConflicts, false)
})

test('exact overlaps count each booking', () => {
  assert.equal(decide(desk(3), [booking(9, 12), booking(9, 12)], 9, 12).hasConflicts, false)
  assert.equal(decide(desk(3), [booking(9, 12), booking(9, 12), booking(9, 12)], 9, 12).hasConflicts, true)
})

test('touching intervals never overlap', () => {
  const room = { type: 'meeting-room' }
  assert.equal(decide(room, [booking(9, 10)], 10, 11).hasConflicts, false)
  assert.equal(decide(room, [booking(11, 12)], 10, 11).hasConflicts, false)
  assert.equal(decide(room, [booking(9, 10)], 9, 10).hasConflicts, true)
  // Back-to-back bookings on a 2-seat desk never stack.
  assert.equal(decide(desk(2), [booking(9, 10), booking(10, 11)], 9, 11).hasConflicts, false)
})

test('capacity 1, a missing capacity and a non-desk are single occupancy', () => {
  for (const amenity of [desk(1), { type: 'desk' }, desk(0), { type: 'meeting-room', capacity: 10 }, null]) {
    assert.equal(decide(amenity, [booking(9, 10)], 9, 12).hasConflicts, true)
    assert.equal(decide(amenity, [], 9, 12).hasConflicts, false)
  }
})

test('the excluded booking, renewals awaiting an admin and unreadable times are ignored', () => {
  const self = booking(9, 12, { id: 'self' })
  const renewal = booking(9, 12, { status: 'pending', renewalOf: 'plan-1' })
  const broken = booking(9, 12, { id: 'broken', startTime: 'not a date' })
  const result = decide({ type: 'meeting-room' }, [self, renewal, broken], 9, 12, { excludeBookingId: 'self' })
  assert.equal(result.hasConflicts, false)
  assert.deepEqual(result.unreadable, ['broken'])
})

test('peak occupancy is clipped to the window', () => {
  const h = (hour) => at(hour).getTime()
  const intervals = [{ start: h(8), end: h(10) }, { start: h(9), end: h(11) }, { start: h(12), end: h(13) }]
  assert.equal(peakOccupancy(intervals, h(9), h(13)), 2)
  assert.equal(peakOccupancy(intervals, h(10), h(13)), 1)
  assert.equal(peakOccupancy(intervals, h(11), h(12)), 0)
})
