import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fc from 'fast-check'
import * as client from '../src/utils/monthlyHours.js'

const require = createRequire(import.meta.url)
const server = require('../functions/monthlyHours.js')

const at = (date, hour) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+07:00`)
const amenityList = [{ id: 'desk-1', type: 'desk' }, { id: 'room', type: 'meeting-room' }]
const amenityMap = new Map(amenityList.map(a => [a.id, a]))
let seq = 0
const booking = (date, from, to, extra = {}) => ({
  id: `b${++seq}`,
  memberId: 'm1',
  amenityId: 'desk-1',
  status: 'approved',
  startTime: at(date, from),
  endTime: at(date, to),
  ...extra
})
// 36h already booked in March 2030: four 9h days.
const march = ['2030-03-04', '2030-03-05', '2030-03-06', '2030-03-07'].map(d => booking(d, 9, 18))

test('only plain desk bookings that are live or done count', () => {
  for (const counts of [b => client.countsTowardLimit(b, amenityList), b => server.countsTowardLimit(b, amenityMap)]) {
    assert.equal(counts(booking('2030-03-01', 9, 10)), true)
    assert.equal(counts(booking('2030-03-01', 9, 10, { status: 'completed' })), true)
    assert.equal(counts(booking('2030-03-01', 9, 10, { status: 'pending' })), true)
    assert.equal(counts(booking('2030-03-01', 9, 10, { status: 'cancelled' })), false)
    assert.equal(counts(booking('2030-03-01', 9, 10, { planType: 'fixed-desk' })), false)
    assert.equal(counts(booking('2030-03-01', 9, 10, { planType: 'partner-desk' })), false)
    assert.equal(counts(booking('2030-03-01', 9, 10, { amenityId: 'room' })), false)
  }
})

test('months are hub months, and a booking is split across them', () => {
  // 22:00 on 31 Mar to 02:00 on 1 Apr, hub time.
  const split = server.hoursByMonth(at('2030-03-31', 22), at('2030-04-01', 2))
  assert.deepEqual([...split.entries()], [['2030-03', 2], ['2030-04', 2]])
  assert.deepEqual([...client.hoursByMonth(at('2030-03-31', 22), at('2030-04-01', 2)).entries()], [...split.entries()])
  // 06:00 hub time on 1 Apr is still 31 Mar in UTC.
  assert.equal(client.hubMonthKey(at('2030-04-01', 6).getTime()), '2030-04')
})

test('a booking that fits is allowed, one that goes over is not', () => {
  const fits = booking('2030-03-08', 9, 13)
  assert.equal(server.monthOverLimit(fits, [...march, fits], amenityMap), null)
  const over = booking('2030-03-08', 9, 14, { status: 'pending' })
  assert.deepEqual(server.monthOverLimit(over, [...march, over], amenityMap), { month: '2030-03', hoursLeft: 4 })
})

test('exactly 40 hours is allowed', () => {
  const forty = Array.from({ length: 40 }, (_, i) => booking('2030-05-02', 0, 1, { id: `h${i}`, startTime: new Date(at('2030-05-02', 0).getTime() + i * 3600e3), endTime: new Date(at('2030-05-02', 1).getTime() + i * 3600e3) }))
  const last = forty[39]
  assert.equal(server.monthOverLimit(last, forty, amenityMap), null)
})

test('cancelled bookings give their hours back; desk plans never take any', () => {
  const freed = march.map((b, i) => (i === 0 ? { ...b, status: 'cancelled' } : b))
  const plan = booking('2030-03-11', 9, 18, { planType: 'fixed-desk' })
  const next = booking('2030-03-08', 9, 18, { status: 'pending' })
  assert.equal(server.monthOverLimit(next, [...freed, plan, next], amenityMap), null)
})

test('other months are not affected', () => {
  const april = booking('2030-04-01', 9, 18, { status: 'pending' })
  assert.equal(server.monthOverLimit(april, [...march, april], amenityMap), null)
})

test('the client blocks a series in the first month it would go over', () => {
  const series = ['2030-03-29', '2030-04-01'].map(d => ({ amenityId: 'desk-1', startTime: at(d, 9), endTime: at(d, 18) }))
  assert.deepEqual(client.monthOverLimit(series, march, amenityList), { month: '2030-03', hoursLeft: 4 })
  // Within a single month, each occurrence uses up hours for the next.
  const may = ['2030-05-06', '2030-05-07', '2030-05-08', '2030-05-09', '2030-05-10'].map(d => ({ amenityId: 'desk-1', startTime: at(d, 9), endTime: at(d, 18) }))
  assert.deepEqual(client.monthOverLimit(may, [], amenityList), { month: '2030-05', hoursLeft: 4 })
  assert.equal(client.monthOverLimit(may.slice(0, 4), [], amenityList), null)
})

test('hours used this month reads the hub month of now', () => {
  assert.equal(client.hoursUsedThisMonth(march, amenityList, at('2030-03-20', 12)), 36)
  assert.equal(client.hoursUsedThisMonth(march, amenityList, at('2030-04-01', 6)), 0)
})

test('of two bookings written together, only the later one is judged against the other', () => {
  const used30 = ['2030-06-03', '2030-06-04', '2030-06-05'].map(d => booking(d, 9, 19, { createMs: 1 }))
  const first = booking('2030-06-10', 9, 15, { status: 'pending', createMs: 100 })
  const second = booking('2030-06-11', 9, 15, { status: 'pending', createMs: 101 })
  const all = [...used30, first, second]
  // The first fits (30 + 6); only the second goes over (30 + 6 + 6).
  assert.equal(server.monthOverLimit(first, all, amenityMap), null)
  assert.deepEqual(server.monthOverLimit(second, all, amenityMap), { month: '2030-06', hoursLeft: 4 })
})

test('the server reads the months a booking touches, plus 31 days before', () => {
  const { from, to } = server.monthWindow(at('2030-06-10', 9), at('2030-06-10', 18))
  assert.equal(new Date(from).toISOString(), '2030-04-30T17:00:00.000Z')
  assert.equal(new Date(to).toISOString(), '2030-06-30T17:00:00.000Z')
})

// What the limit query selects: startTime inside the window.
const inWindow = (b, judged) => {
  const { from, to } = server.monthWindow(judged.startTime, judged.endTime)
  return b.startTime.getTime() >= from && b.startTime.getTime() < to
}

test('a booking that starts before the month and runs into it is read and counted', () => {
  const judged = booking('2030-06-10', 9, 15, { status: 'pending', createMs: 100 })
  // The longest a member can write: 24 hours, ending 23 hours into June.
  const overnight = booking('2030-05-31', 23, 0, { endTime: at('2030-06-01', 23), createMs: 1 })
  // An admin-written stay with no 24-hour cap: 20 May to 2 June 12:00.
  const stay = booking('2030-05-20', 9, 0, { endTime: at('2030-06-02', 12), createMs: 2 })
  const others = [overnight, stay]
  assert.deepEqual(others.map(b => inWindow(b, judged)), [true, true])
  assert.equal(server.usageByMonth(others, amenityMap).get('2030-06'), 23 + 36)
  assert.equal(client.usageByMonth(others, amenityList).get('2030-06'), 23 + 36)
  // 59h already in June: a 6h booking is over, with nothing left.
  assert.deepEqual(server.monthOverLimit(judged, [...others, judged], amenityMap), { month: '2030-06', hoursLeft: 0 })
  // A 24h booking ending exactly as the month starts has no hours in it.
  const before = booking('2030-05-31', 0, 0, { endTime: at('2030-06-01', 0) })
  assert.equal(server.usageByMonth([before], amenityMap).get('2030-06'), undefined)
})

test('bookings with ISO-string times are read by their own window and counted', () => {
  const judged = booking('2030-06-10', 9, 15, { status: 'pending', createMs: 100 })
  const window = server.monthWindow(judged.startTime, judged.endTime)
  const legacy = server.legacyStringWindow(window)
  assert.deepEqual(legacy, { from: '2030-04-29T17:00:00.000Z', to: '2030-07-01T17:00:00.000Z' })
  // The same instants in UTC and with a hub offset both fall inside it as text.
  const strings = ['2030-06-03', '2030-06-04', '2030-06-05', '2030-06-06'].flatMap((d, i) => [
    booking(d, 9, 14, { startTime: at(d, 9).toISOString(), endTime: at(d, 14).toISOString(), createMs: i }),
    booking(d, 14, 18, { startTime: `${d}T14:00:00+07:00`, endTime: `${d}T18:00:00+07:00`, createMs: i })
  ])
  for (const b of strings) assert.ok(b.startTime >= legacy.from && b.startTime < legacy.to)
  for (const edge of ['2030-06-01T00:00:00+07:00', '2030-06-30T23:00:00+07:00', '2030-05-31T17:00:00.000Z']) {
    assert.ok(edge >= legacy.from && edge < legacy.to)
  }
  assert.equal(server.usageByMonth(strings, amenityMap).get('2030-06'), 36)
  assert.equal(client.usageByMonth(strings, amenityList).get('2030-06'), 36)
  assert.deepEqual(server.monthOverLimit(judged, [...strings, judged], amenityMap), { month: '2030-06', hoursLeft: 4 })
})

// Generated ranges (#422): the two copies must agree on any range, above all
// ones crossing hub month boundaries or spanning several months.
const MONTH_EDGE_MS = at('2030-04-01', 0).getTime()
const QUARTER_HOUR = 15 * 60e3
// Starts within two days of a hub month boundary; lasts up to 70 days.
const rangeArb = fc.tuple(fc.integer({ min: -192, max: 192 }), fc.integer({ min: 1, max: 70 * 96 }))
  .map(([offset, length]) => ({
    startTime: new Date(MONTH_EDGE_MS + offset * QUARTER_HOUR),
    endTime: new Date(MONTH_EDGE_MS + (offset + length) * QUARTER_HOUR)
  }))
const bookingArb = fc.record({
  id: fc.uuid(),
  range: rangeArb,
  amenityId: fc.constantFrom('desk-1', 'room'),
  status: fc.constantFrom('pending', 'approved', 'checked-in', 'completed', 'cancelled'),
  planType: fc.constantFrom(undefined, 'fixed-desk', 'partner-desk')
}).map(({ range, ...rest }) => ({ memberId: 'm1', ...range, ...rest }))
const near = (a, b) => a.size === b.size && [...a].every(([key, hours]) => Math.abs(b.get(key) - hours) < 1e-9)

test('client and server split any generated range into the same hub months', () => {
  fc.assert(fc.property(rangeArb, ({ startTime, endTime }) =>
    near(client.hoursByMonth(startTime, endTime), server.hoursByMonth(startTime, endTime))), { numRuns: 1000 })
})

test('client and server count the same monthly usage for generated bookings', () => {
  fc.assert(fc.property(fc.array(bookingArb, { maxLength: 8 }), (bookings) =>
    near(client.usageByMonth(bookings, amenityList), server.usageByMonth(bookings, amenityMap))), { numRuns: 500 })
})

test('client and server agree on whether a generated booking goes over the limit', () => {
  fc.assert(fc.property(fc.array(bookingArb, { maxLength: 8 }), rangeArb, (others, range) => {
    const next = { id: 'next', memberId: 'm1', amenityId: 'desk-1', status: 'pending', ...range }
    const fromClient = client.monthOverLimit([next], others, amenityList)
    const fromServer = server.monthOverLimit(next, [...others, next], amenityMap)
    return (fromClient === null) === (fromServer === null) &&
      (fromClient === null || (fromClient.month === fromServer.month && Math.abs(fromClient.hoursLeft - fromServer.hoursLeft) < 1e-9))
  }), { numRuns: 500 })
})

test('hubMonthResetsAt is the 1st of the next hub month at 00:00 hub time', () => {
  assert.equal(client.hubMonthResetsAt(at('2026-12-10', 19)).toISOString(), '2026-12-31T17:00:00.000Z')
  // 23:30 on Dec 31, hub time: still December.
  assert.equal(client.hubMonthResetsAt(new Date('2026-12-31T23:30:00+07:00')).toISOString(), '2026-12-31T17:00:00.000Z')
  // 00:30 on Jan 1 hub time is 17:30 Dec 31 UTC: already January, so it resets Feb 1.
  assert.equal(client.hubMonthResetsAt(new Date('2027-01-01T00:30:00+07:00')).toISOString(), '2027-01-31T17:00:00.000Z')
})
