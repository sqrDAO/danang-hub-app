import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { makeStore } from './helpers/mcpStore.js'
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { getEventOrganizerProfile } = require('../functions/eventOrganizer')
const { isMemberEmailVerified } = await import('../src/utils/memberEmail.js')

// Stands in for a Firestore Timestamp, which a callable would send as an object.
const provedAt = { toDate: () => new Date('2026-11-21T00:00:00.000Z') }

const organizer = {
  displayName: 'Alice', photoURL: 'https://img/a.png', membershipType: 'member',
  jobTitle: 'Founder', company: 'Hub', bio: 'Builds things', linkedIn: 'https://linkedin.com/in/a',
  website: 'https://a.dev', email: 'alice@example.com', verifiedEmail: 'alice@example.com',
  verifiedEmailAt: provedAt, phone: '+84905123456', gender: 'female', partnerId: 'p-1', walletAddress: '0xabc',
  locale: 'vi', notificationPreferences: { email: true }
}
const { db } = makeStore({
  'members/alice': organizer,
  'members/bob': { displayName: 'Bob', membershipType: 'member' },
  'members/admin': { membershipType: 'admin' },
  'events/live': { status: 'approved', organizerId: 'alice' },
  'events/draft': { status: 'pending', organizerId: 'alice' },
  'events/refused': { status: 'rejected', organizerId: 'alice' },
  'events/orphan': { status: 'approved', organizerId: 'gone' }
})
const load = (uid, eventId) => getEventOrganizerProfile(db, uid, eventId)
const code = (expected) => (error) => error.code === expected

test('a member sees the host profile of an approved event, modal fields only', async () => {
  assert.deepEqual(await load('bob', 'live'), {
    id: 'alice', displayName: 'Alice', photoURL: 'https://img/a.png', membershipType: 'member',
    jobTitle: 'Founder', company: 'Hub', bio: 'Builds things', linkedIn: 'https://linkedin.com/in/a',
    website: 'https://a.dev', email: 'alice@example.com', verifiedEmail: 'alice@example.com',
    verifiedEmailAt: '2026-11-21T00:00:00.000Z', phone: '+84905123456'
  })
})

test('verifiedEmail is returned only for the current email', async () => {
  const { db: stale } = makeStore({
    'members/bob': { membershipType: 'member' },
    'members/alice': { email: 'new@example.com', verifiedEmail: 'old@example.com', verifiedEmailAt: provedAt },
    'events/live': { status: 'approved', organizerId: 'alice' }
  })
  const profile = await getEventOrganizerProfile(stale, 'bob', 'live')
  assert.equal(profile.verifiedEmail, null)
  assert.equal(profile.verifiedEmailAt, null)
  assert.equal(JSON.stringify(profile).includes('old@example.com'), false)
})

test('marked proof reads as verified in the host modal (#394)', async () => {
  assert.equal(isMemberEmailVerified(await load('bob', 'live')), true)
})

test('unmarked legacy proof is not returned (#339)', async () => {
  const { db: legacy } = makeStore({
    'members/bob': { membershipType: 'member' },
    'members/alice': { email: 'alice@example.com', verifiedEmail: 'alice@example.com' },
    'events/live': { status: 'approved', organizerId: 'alice' }
  })
  const profile = await getEventOrganizerProfile(legacy, 'bob', 'live')
  assert.equal(profile.verifiedEmail, null)
  assert.equal(profile.verifiedEmailAt, null)
  assert.equal(isMemberEmailVerified(profile), false)
})

test('callers must be signed-in members', async () => {
  await assert.rejects(load(undefined, 'live'), code('unauthenticated'))
  await assert.rejects(load('stranger', 'live'), code('permission-denied'))
})

test('pending and rejected events show their host only to the organizer and admins', async () => {
  await assert.rejects(load('bob', 'draft'), code('permission-denied'))
  await assert.rejects(load('bob', 'refused'), code('permission-denied'))
  assert.equal((await load('alice', 'draft')).displayName, 'Alice')
  assert.equal((await load('admin', 'refused')).displayName, 'Alice')
})

test('unknown events and deleted organizers are not-found', async () => {
  await assert.rejects(load('bob', 'missing'), code('not-found'))
  await assert.rejects(load('bob', 'orphan'), code('not-found'))
  await assert.rejects(load('bob', ''), code('invalid-argument'))
})
