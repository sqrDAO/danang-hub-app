import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { bookingInterval } = require('../functions/bookingTimes.js')

const stamp = (iso) => ({ toDate: () => new Date(iso) })

test('reads Timestamps, Dates and ISO strings', () => {
  const start = '2030-01-01T02:00:00.000Z'
  const end = '2030-01-01T10:00:00.000Z'
  for (const wrap of [stamp, (iso) => new Date(iso), (iso) => iso]) {
    const interval = bookingInterval({ startTime: wrap(start), endTime: wrap(end) })
    assert.equal(interval.start.toISOString(), start)
    assert.equal(interval.end.toISOString(), end)
  }
})

test('a booking with a missing or unreadable time has no interval', () => {
  const ok = stamp('2030-01-01T02:00:00.000Z')
  const broken = [
    {},
    { startTime: ok },
    { endTime: ok },
    { startTime: ok, endTime: null },
    { startTime: 'not a date', endTime: ok },
    { startTime: ok, endTime: { nested: true } },
    { startTime: ok, endTime: { toDate: () => 'nope' } },
    null
  ]
  for (const booking of broken) assert.equal(bookingInterval(booking), null)
})
