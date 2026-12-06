import test from 'node:test'
import assert from 'node:assert/strict'
import { Timestamp } from 'firebase/firestore'
import { formatMemberSince, formatMemberSinceDetail } from '../src/utils/memberSince.js'

// Echoes the key and count so assertions read the chosen branch.
const t = (key, opts) => (opts?.count === undefined ? key : `${key}:${opts.count}`)
const NOW = new Date('2027-01-20T00:00:00Z')

const withTimezones = (zones, fn) => {
  const savedTz = process.env.TZ
  try {
    for (const tz of zones) {
      process.env.TZ = tz
      fn(tz)
    }
  } finally {
    if (savedTz === undefined) delete process.env.TZ
    else process.env.TZ = savedTz
  }
}

test('Member since detail shows the same hub date and text in any viewer timezone', () => {
  withTimezones(['Asia/Ho_Chi_Minh', 'America/Bogota'], (tz) => {
    assert.equal(formatMemberSinceDetail('2026-11-20T12:00:00', t, NOW), '20/11/2026 (profile.memberSinceRelative.months:2)', tz)
    assert.equal(formatMemberSinceDetail('2026-11-20T20:00:00', t, NOW), '21/11/2026 (profile.memberSinceRelative.months:2)', tz)
  })
})

test('a Firestore Timestamp renders a date, not Invalid Date', () => {
  const createdAt = Timestamp.fromDate(new Date('2026-11-20T12:00:00Z'))
  assert.equal(formatMemberSinceDetail(createdAt, t, NOW), '20/11/2026 (profile.memberSinceRelative.months:2)')
})

test('a missing or unparseable createdAt shows common.na', () => {
  for (const createdAt of [undefined, null, '', 'not a date', '2026-02-30']) {
    assert.equal(formatMemberSinceDetail(createdAt, t, NOW), 'common.na', String(createdAt))
  }
})

test('relative text picks the right bucket', () => {
  const ago = (days) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000)
  assert.equal(formatMemberSince(ago(10), t, NOW), 'profile.memberSinceRelative.lessThanMonth')
  assert.equal(formatMemberSince(ago(30), t, NOW), 'profile.memberSinceRelative.oneMonth')
  assert.equal(formatMemberSince(ago(300), t, NOW), 'profile.memberSinceRelative.months:10')
  assert.equal(formatMemberSince(ago(400), t, NOW), 'profile.memberSinceRelative.oneYear')
  assert.equal(formatMemberSince(ago(800), t, NOW), 'profile.memberSinceRelative.years:2')
})
