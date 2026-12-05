import test from 'node:test'
import assert from 'node:assert/strict'
import { Timestamp } from 'firebase/firestore'
import { compareMembersCreatedAt, memberCreatedAtDate } from '../src/utils/memberSort.js'
import { formatDateDDMMYYYY } from '../src/utils/timezone.js'

test('mixed ISO strings and Firestore timestamps sort newest first without changing documents', () => {
  const timestamp = Timestamp.fromDate(new Date('2026-11-20T12:00:00Z'))
  const members = [
    { id: 'old', createdAt: '2026-11-19T12:00:00.000Z' },
    { id: 'timestamp', createdAt: timestamp },
    { id: 'new', createdAt: '2026-11-21T12:00:00.000Z' },
    { id: 'like', createdAt: { toDate: () => new Date('2026-11-20T13:00:00Z') } }
  ]
  assert.deepEqual(members.sort(compareMembersCreatedAt).map(m => m.id), ['new', 'like', 'timestamp', 'old'])
  assert.equal(members[2].createdAt, timestamp)
})

test('missing and invalid dates stay in the roster after valid dates', () => {
  const invalid = [undefined, null, '', 'invalid', {}, false, [], { toDate: 'not a function' }, new Date(NaN)]
  const members = invalid.map((createdAt, id) => ({ id, createdAt }))
  members.push({ id: 'epoch', createdAt: 0 }, { id: 'before-epoch', createdAt: new Date('1960-01-01T00:00:00Z') })
  assert.deepEqual(members.sort(compareMembersCreatedAt).map(m => m.id), ['epoch', 'before-epoch', ...invalid.keys()])
})

test('equivalent instants retain input order across representations and offsets', () => {
  const members = [
    { id: 'offset', createdAt: '2026-11-20T19:00:00+07:00' },
    { id: 'timestamp', createdAt: Timestamp.fromDate(new Date('2026-11-20T12:00:00Z')) },
    { id: 'iso', createdAt: '2026-11-20T12:00:00.000Z' }
  ]
  assert.deepEqual(members.sort(compareMembersCreatedAt).map(m => m.id), ['offset', 'timestamp', 'iso'])
})

test('orders distinct nanoseconds and preserves ties across offsets before the epoch', () => {
  const older = '1970-01-01T06:59:59.999000100+07:00'
  const newer = new Timestamp(-1, 999000101)
  const equal = '1969-12-31T23:59:59.999000101Z'
  const members = [older, newer, equal].map(createdAt => ({ createdAt }))
  assert.deepEqual(members.sort(compareMembersCreatedAt).map(m => m.createdAt), [newer, equal, older])
})

test('rejects calendar overflow while accepting leap days and offsets crossing midnight', () => {
  const dates = ['2026-02-30T12:00:00Z', '2025-02-29', '2024-02-29T23:30:00-02:00', '2026-03-01']
  const members = dates.map(createdAt => ({ createdAt }))
  assert.deepEqual(members.sort(compareMembersCreatedAt).map(m => m.createdAt), [dates[3], dates[2], dates[0], dates[1]])
})

test('offset-free date-times read as UTC whatever the viewer timezone', () => {
  const savedTz = process.env.TZ
  try {
    for (const tz of ['UTC', 'Asia/Ho_Chi_Minh']) {
      process.env.TZ = tz
      const timestamp = Timestamp.fromDate(new Date('2026-11-20T12:00:00Z'))
      assert.equal(compareMembersCreatedAt({ createdAt: '2026-11-20T12:00:00' }, { createdAt: timestamp }), 0, tz)
      assert.equal(compareMembersCreatedAt({ createdAt: '2026-11-20T19:00:00+07:00' }, { createdAt: timestamp }), 0, tz)
      assert.equal(compareMembersCreatedAt({ createdAt: '2026-11-20' }, { createdAt: Timestamp.fromDate(new Date('2026-11-20T00:00:00Z')) }), 0, tz)
      const members = ['2026-11-20T12:00:00.000000001', '2026-11-20T12:00:00.000000002', '2026-11-20T12:00'].map(createdAt => ({ createdAt }))
      assert.deepEqual(members.sort(compareMembersCreatedAt).map(m => m.createdAt), ['2026-11-20T12:00:00.000000002', '2026-11-20T12:00:00.000000001', '2026-11-20T12:00'], tz)
    }
  } finally {
    if (savedTz === undefined) delete process.env.TZ
    else process.env.TZ = savedTz
  }
})

test('memberCreatedAtDate shows the same hub date whatever the viewer timezone', () => {
  const savedTz = process.env.TZ
  try {
    for (const tz of ['Asia/Ho_Chi_Minh', 'America/Bogota']) {
      process.env.TZ = tz
      const shown = (createdAt) => formatDateDDMMYYYY(memberCreatedAtDate(createdAt))
      assert.equal(shown('2026-11-20T12:00:00'), '20/11/2026', tz)
      assert.equal(shown('2026-11-20T20:00:00'), '21/11/2026', tz)
      assert.equal(shown('2026-11-20T20:00'), '21/11/2026', tz)
      assert.equal(shown('2026-11-20'), '20/11/2026', tz)
    }
  } finally {
    if (savedTz === undefined) delete process.env.TZ
    else process.env.TZ = savedTz
  }
})

test('memberCreatedAtDate returns the instant the sort compares', () => {
  const instant = new Date('2026-11-20T12:00:00Z').getTime()
  const timestamp = Timestamp.fromDate(new Date(instant))
  const sameInstant = ['2026-11-20T12:00:00', '2026-11-20T12:00:00Z', '2026-11-20T19:00:00+07:00', timestamp, new Date(instant), instant]
  for (const createdAt of sameInstant) assert.equal(memberCreatedAtDate(createdAt).getTime(), instant, String(createdAt))
  assert.equal(memberCreatedAtDate('2026-11-20T12:00:00.123456789').getTime(), instant + 123)
})

test('memberCreatedAtDate is null for missing or unparseable values', () => {
  for (const createdAt of [undefined, null, '', 'invalid', '2026-02-30', {}, new Date(NaN)]) {
    assert.equal(memberCreatedAtDate(createdAt), null, String(createdAt))
  }
})
