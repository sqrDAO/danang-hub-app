// Property tests for the booking availability rule (issue #422) against a
// brute-force model: with whole-hour times, occupancy is constant over each
// hour, so the model counts seats hour by hour.
import test from 'node:test'
import { createRequire } from 'node:module'
import fc from 'fast-check'
import { findLocalBookingConflicts } from '../src/services/localDevStore.js'

const require = createRequire(import.meta.url)
const { decideAvailability } = require('../functions/availabilityDecision.js')

const DAY_MS = Date.parse('2030-06-10T00:00:00+07:00')
const at = (hour) => new Date(DAY_MS + hour * 3600e3)
const HOURS = 12

const interval = fc.tuple(fc.integer({ min: 0, max: HOURS - 1 }), fc.integer({ min: 1, max: HOURS }))
  .map(([start, length]) => ({ start, end: Math.min(start + length, HOURS) }))
const bookingArb = fc.record({
  span: interval,
  status: fc.constantFrom('pending', 'approved', 'checked-in'),
  renewal: fc.boolean(),
  unreadable: fc.boolean()
}, { requiredKeys: ['span', 'status'] })
const amenityArb = fc.oneof(
  fc.record({ type: fc.constant('desk'), capacity: fc.integer({ min: 0, max: 4 }) }),
  fc.record({ type: fc.constantFrom('meeting-room', 'event-space'), capacity: fc.integer({ min: 1, max: 4 }) })
)
const caseArb = fc.record({
  amenity: amenityArb,
  bookings: fc.array(bookingArb, { maxLength: 8 }),
  request: interval,
  exclude: fc.option(fc.nat({ max: 7 }), { nil: undefined })
})

const toDocs = (bookings) => bookings.map((b, i) => ({
  id: `b${i}`,
  data: {
    status: b.status,
    ...(b.renewal ? { renewalOf: 'plan-1' } : {}),
    startTime: b.unreadable ? 'garbage' : at(b.span.start),
    endTime: at(b.span.end)
  }
}))
const decide = ({ amenity, bookings, request, exclude }) => decideAvailability({
  bookings: toDocs(bookings),
  amenity,
  startTime: at(request.start).toISOString(),
  endTime: at(request.end).toISOString(),
  excludeBookingId: exclude === undefined ? undefined : `b${exclude}`
})

// The model: which bookings hold a seat, and how many sit in each hour.
const seatHolders = ({ bookings, exclude }) => bookings.filter((b, i) =>
  i !== exclude && !b.unreadable && !(b.renewal && b.status === 'pending'))
const seatsInHour = (holders, hour) => holders.filter(b => b.span.start <= hour && hour < b.span.end).length
const modelPeak = (c) => {
  const holders = seatHolders(c)
  let peak = 0
  for (let hour = c.request.start; hour < c.request.end; hour += 1) peak = Math.max(peak, seatsInHour(holders, hour))
  return peak
}
const seats = (amenity) => (amenity.type === 'desk' && amenity.capacity > 0 ? amenity.capacity : 1)
const modelConflicts = (c) => modelPeak(c) >= seats(c.amenity)

const run = (property) => fc.assert(property, { numRuns: 2000 })

test('the decision matches the hour-by-hour model', () => {
  run(fc.property(caseArb, (c) => decide(c).hasConflicts === modelConflicts(c)))
})

test('an accepted request never puts more people on the amenity than it has seats', () => {
  run(fc.property(caseArb, (c) => {
    fc.pre(!decide(c).hasConflicts)
    const holders = [...seatHolders(c), { span: c.request }]
    for (let hour = 0; hour < HOURS; hour += 1) {
      // Hours outside the request are as they were; inside, one more fits.
      const inside = c.request.start <= hour && hour < c.request.end
      if (inside && seatsInHour(holders, hour) > seats(c.amenity)) return false
    }
    return true
  }))
})

test('a request is always accepted when its peak plus one fits', () => {
  run(fc.property(caseArb, (c) => {
    fc.pre(modelPeak(c) + 1 <= seats(c.amenity))
    return decide(c).hasConflicts === false
  }))
})

test('single-occupancy: a conflict exactly when some booking overlaps; touching never does', () => {
  run(fc.property(caseArb, (c) => {
    fc.pre(seats(c.amenity) === 1)
    const overlap = seatHolders(c).some(b => b.span.start < c.request.end && b.span.end > c.request.start)
    return decide(c).hasConflicts === overlap
  }))
})

test('the order of existing bookings does not change the decision', () => {
  run(fc.property(caseArb, fc.nat(), (c, seed) => {
    const order = c.bookings.map((b, i) => ({ b, key: (i * 7919 + seed) % 104729 })).sort((x, y) => x.key - y.key)
    const exclude = c.exclude === undefined ? undefined : order.findIndex(o => o.b === c.bookings[c.exclude])
    const shuffled = { ...c, bookings: order.map(o => o.b), exclude: exclude === -1 ? undefined : exclude }
    return decide(shuffled).hasConflicts === decide(c).hasConflicts
  }))
})

test('the local dev store decides like the server', () => {
  run(fc.property(caseArb, (c) => {
    const docs = toDocs(c.bookings).filter(d => !c.bookings[Number(d.id.slice(1))].unreadable)
    const local = findLocalBookingConflicts(
      docs.map(d => ({ id: d.id, amenityId: 'a1', ...d.data })),
      [{ id: 'a1', ...c.amenity }],
      { amenityId: 'a1', startTime: at(c.request.start), endTime: at(c.request.end), excludeId: c.exclude === undefined ? undefined : `b${c.exclude}` }
    )
    const server = decideAvailability({ bookings: docs, amenity: c.amenity, startTime: at(c.request.start), endTime: at(c.request.end), excludeBookingId: c.exclude === undefined ? undefined : `b${c.exclude}` })
    return local.hasConflicts === server.hasConflicts
  }))
})
