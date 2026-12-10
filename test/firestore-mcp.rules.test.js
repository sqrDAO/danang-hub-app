import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore'
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { createBookingTools } = require('../functions/mcpBookings')
const { hubDay, MCP_DAILY_CREATE_LIMIT } = require('../functions/mcpQuota')
const { registerClient } = require('../functions/oauth/register')
const { authorize } = require('../functions/oauth/authorize')
const { createConsentService } = require('../functions/oauth/consent')
const { token, validateAccessToken } = require('../functions/oauth/token')
const { s256 } = require('../functions/oauth/util')
const { RESOURCE } = require('../functions/oauth/config')
const { rangeOverlapsClosure } = require('../functions/hubClosures')

const SERVER_ONLY = ['mcpTokens', 'mcpTokenOwners', 'mcpBookingLocks', 'mcpMemberQuotas', 'oauthClients',
  'oauthRequests', 'oauthCodes', 'oauthGrants', 'oauthTokens', 'oauthRateLimits']

test('MCP and OAuth secrets, owner indexes and locks deny all client access', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST
}, async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-mcp-rules',
    firestore: { rules: await readFile('firestore.rules', 'utf8') } })
  try {
    await env.withSecurityRulesDisabled(async c => {
      await setDoc(doc(c.firestore(), 'members/admin'), { membershipType: 'admin' })
      for (const collection of SERVER_ONLY) {
        await setDoc(doc(c.firestore(), collection, 'owner'), { uid: 'owner' })
      }
    })
    for (const c of [env.authenticatedContext('owner'), env.authenticatedContext('other'), env.authenticatedContext('admin'), env.unauthenticatedContext()]) {
      for (const collection of SERVER_ONLY) {
        const ref = doc(c.firestore(), collection, 'owner')
        await assertFails(getDoc(ref))
        await assertFails(setDoc(ref, { uid: 'owner' }))
        await assertFails(deleteDoc(ref))
      }
    }
  } finally { await env.cleanup() }
})

test('Firestore transactions serialize competing MCP creates for one seat', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST
}, async () => {
  const app = initializeApp({ projectId: 'demo-mcp-concurrency' }, 'mcp-concurrency')
  const db = getFirestore(app)
  try {
    await db.collection('members').doc('owner').set({ displayName: 'Test', company: 'Hub', jobTitle: 'Builder' })
    await db.collection('mcpTokens').doc('hash').set({ uid: 'owner', expiresAt: Date.now() + 60000 })
    await db.collection('amenities').doc('desk').set({ type: 'desk', capacity: 1 })
    const handlers = createBookingTools(db, {
      isWithinAmenityHours: () => true,
      computeBookingAvailability: async ({ readQuery }) => {
        const snapshot = await readQuery(db.collection('bookings').where('amenityId', '==', 'desk'))
        return { hasConflicts: snapshot.docs.some(d => d.data().status === 'pending'), conflicts: [] }
      }
    })
    const start = new Date(Date.now() + 7 * 86400000)
    const args = { amenityId: 'desk', startTime: start.toISOString(), endTime: new Date(+start + 3600000).toISOString() }
    const principal = { uid: 'owner', hash: 'hash' }
    const results = await Promise.allSettled(['first', 'second'].map(requestId => handlers.create_booking(principal, { ...args, requestId })))
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
    assert.match(results.find(r => r.status === 'rejected').reason.message, /full/)
    assert.equal((await db.collection('bookings').get()).size, 1)
  } finally { await deleteApp(app) }
})

test('Firestore transactions apply the per-member MCP caps across tokens', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST
}, async () => {
  const app = initializeApp({ projectId: 'demo-mcp-caps' }, 'mcp-caps')
  const db = getFirestore(app)
  try {
    await db.collection('members').doc('owner').set({ displayName: 'Test', company: 'Hub', jobTitle: 'Builder' })
    for (const hash of ['one', 'two']) {
      await db.collection('mcpTokens').doc(hash).set({ uid: 'owner', expiresAt: Date.now() + 60000 })
    }
    await db.collection('amenities').doc('room').set({ type: 'meeting-room', capacity: 1 })
    const handlers = createBookingTools(db, { isWithinAmenityHours: () => true,
      computeBookingAvailability: async () => ({ hasConflicts: false, conflicts: [] }) })
    const create = (hash, day) => {
      const start = new Date(Date.now() + day * 86400000)
      return handlers.create_booking({ uid: 'owner', hash }, { amenityId: 'room', requestId: 'r' + day,
        startTime: start.toISOString(), endTime: new Date(+start + 3600000).toISOString() })
    }
    for (let day = 1; day <= 5; day++) await create(day % 2 ? 'one' : 'two', day)
    await assert.rejects(create('two', 6), /already have 5 pending non-desk/)
    assert.equal((await db.collection('bookings').get()).size, 5)
    assert.equal((await db.collection('mcpMemberQuotas').doc('owner').get()).get('creates'), 5)
  } finally { await deleteApp(app) }
})

// Contention (#329): the in-memory store in test/helpers/mcpStore.js runs
// transactions one at a time, so these race the real handlers on the emulator.
const emulated = { skip: !process.env.FIRESTORE_EMULATOR_HOST }
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback'
const FORM = { headers: { 'content-type': 'application/x-www-form-urlencoded' } }
const verifier = 'v'.repeat(43)

// A fresh app and an emptied project per test, so each test sees only its own
// documents, even when rerun against an emulator that is still running.
const withDb = async (name, fn) => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-${name}/databases/(default)/documents`,
    { method: 'DELETE' })
  const app = initializeApp({ projectId: `demo-${name}` }, name)
  try { await fn(getFirestore(app)) } finally { await deleteApp(app) }
}
// Registers a client and starts authorize; `approve` approves that one request.
const startOauth = async (db, raceDb = db) => {
  const client = (await registerClient(db, { redirect_uris: [CLAUDE], client_name: 'Claude' }, { ip: '1.2.3.4' })).body
  const started = await authorize(db, { response_type: 'code', client_id: client.client_id, redirect_uri: CLAUDE,
    code_challenge: s256(verifier), code_challenge_method: 'S256', resource: RESOURCE, scope: 'bookings', state: 's' })
  const request = new URL(started.location).searchParams.get('request')
  const browser = /^__session=([a-f0-9]{64});/.exec(started.headers['Set-Cookie'])[1]
  const consent = createConsentService(raceDb, { getUser: async () => ({}) }, async () => {})
  return { clientId: client.client_id, approve: () => consent.handle('member', { action: 'approve', request, browser }) }
}
const codeOf = ({ redirectUrl }) => new URL(redirectUrl).searchParams.get('code')
const exchange = (db, clientId, code) => token(db, { grant_type: 'authorization_code', client_id: clientId, code,
  redirect_uri: CLAUDE, code_verifier: verifier, resource: RESOURCE }, FORM)
const refresh = (db, clientId, refreshToken) => token(db, { grant_type: 'refresh_token', client_id: clientId,
  refresh_token: refreshToken }, FORM)
const issued = (responses) => responses.filter(r => r.status === 200)
const liveAccessTokens = async (db, responses) => (await Promise.all(issued(responses)
  .map(r => validateAccessToken(db, r.body.access_token)))).filter(r => r.uid).length
const onlyGrant = async (db) => (await db.collection('oauthGrants').get()).docs[0].data()
// Forces a real race: every racer's transaction parks right after its first
// read of a document in `contested` until all `racers` have made that read,
// so no racer can commit before the others have read the same state. Without
// it, one call could commit before the other's transaction starts, and the
// sequential path would satisfy the same assertions. Only first attempts
// park; retries after the emulator aborts a loser run straight through. A
// handler that reads the contested document outside its transaction never
// reaches the barrier, so each test asserts `racersMet` after the race.
const racing = (db, contested, racers) => {
  const arrived = []
  const timeout = setTimeout(() => arrived.forEach(({ reject }) =>
    reject(new Error(`racers never all read ${contested} in a transaction`))), 10000).unref()
  const meet = () => new Promise((resolve, reject) => {
    arrived.push({ resolve, reject })
    if (arrived.length === racers) { clearTimeout(timeout); arrived.forEach(r => r.resolve()) }
  })
  let parked = 0
  const parkAfterRead = (tx) => {
    let done = false
    const get = async (ref) => {
      const read = await tx.get(ref)
      if (!done && ref.parent?.id === contested && parked < racers) { done = true; parked++; await meet() }
      return read
    }
    return new Proxy(tx, { get: (t, key) => key === 'get' ? get : (typeof t[key] === 'function' ? t[key].bind(t) : t[key]) })
  }
  return new Proxy(db, { get: (target, key) => key === 'racersMet' ? parked === racers
    : key === 'runTransaction'
    ? (fn, options) => target.runTransaction(tx => fn(parkAfterRead(tx)), options)
    : (typeof target[key] === 'function' ? target[key].bind(target) : target[key]) })
}
// Hub days are UTC+7 with no DST. The handler reads the clock itself, so a
// test that seeds today's quota waits out the last seconds before Hub
// midnight instead of letting the counter reset mid-test.
const awayFromHubMidnight = async () => {
  const left = 86400000 - (Date.now() + 7 * 3600000) % 86400000
  if (left < 60000) await new Promise(resolve => setTimeout(resolve, left + 1000))
}

test('two concurrent approvals of one consent request create one grant and one code', emulated, async () => {
  await withDb('oauth-consent-race', async (db) => {
    const race = racing(db, 'oauthRequests', 2)
    const { approve } = await startOauth(db, race)
    const results = await Promise.allSettled([approve(), approve()])
    assert.ok(race.racersMet, 'both approvals read the request in a transaction')
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
    assert.match(codeOf(results.find(r => r.status === 'fulfilled').value), /^[a-f0-9]{64}$/)
    assert.equal(results.find(r => r.status === 'rejected').reason.code, 'not-found', 'request already consumed')
    assert.equal((await db.collection('oauthGrants').get()).size, 1)
    assert.equal((await db.collection('oauthCodes').get()).size, 1)
    assert.equal((await db.collection('oauthRequests').get()).size, 0)
  })
})

// The losing request is a replay, which revokes the grant (token.js), so in
// the end no token stays usable: stricter than "at most one".
test('two concurrent exchanges of one authorization code yield one access token, then revoke the grant', emulated, async () => {
  await withDb('oauth-code-race', async (db) => {
    const { clientId, approve } = await startOauth(db)
    const code = codeOf(await approve())
    const race = racing(db, 'oauthCodes', 2)
    const responses = await Promise.all([exchange(race, clientId, code), exchange(race, clientId, code)])
    assert.ok(race.racersMet, 'both exchanges read the code in a transaction')
    assert.equal(issued(responses).length, 1)
    assert.equal(responses.find(r => r.status !== 200).body.error, 'invalid_grant')
    assert.equal(await liveAccessTokens(db, responses), 0)
    assert.equal((await onlyGrant(db)).revoked, true)
  })
})

test('two concurrent refreshes with one refresh token issue one token pair, then revoke the grant', emulated, async () => {
  await withDb('oauth-refresh-race', async (db) => {
    const { clientId, approve } = await startOauth(db)
    const first = await exchange(db, clientId, codeOf(await approve()))
    const refreshToken = first.body.refresh_token
    const race = racing(db, 'oauthTokens', 2)
    const responses = await Promise.all([refresh(race, clientId, refreshToken), refresh(race, clientId, refreshToken)])
    assert.ok(race.racersMet, 'both refreshes read the token in a transaction')
    assert.equal(issued(responses).length, 1)
    assert.equal(responses.find(r => r.status !== 200).body.error, 'invalid_grant')
    assert.equal(await liveAccessTokens(db, [first, ...responses]), 0)
    assert.equal((await db.collection('oauthTokens').get()).size, 0, 'the replay deleted every token of the grant')
    assert.equal((await onlyGrant(db)).revoked, true)
  })
})

test('concurrent MCP creates for one member stop at the daily cap', emulated, async () => {
  await withDb('mcp-daily-cap-race', async (db) => {
    await awayFromHubMidnight()
    await db.collection('members').doc('owner').set({ displayName: 'Test', company: 'Hub', jobTitle: 'Builder' })
    await db.collection('mcpTokens').doc('hash').set({ uid: 'owner', expiresAt: Date.now() + 60000 })
    // One desk per create, so the per-amenity booking lock can't serialize them.
    const desks = ['desk1', 'desk2', 'desk3']
    for (const id of desks) await db.collection('amenities').doc(id).set({ type: 'desk', capacity: 1 })
    await db.collection('mcpMemberQuotas').doc('owner').set({ day: hubDay(Date.now()), creates: MCP_DAILY_CREATE_LIMIT - 2 })
    const race = racing(db, 'mcpMemberQuotas', desks.length)
    const handlers = createBookingTools(race, { isWithinAmenityHours: () => true,
      computeBookingAvailability: async () => ({ hasConflicts: false, conflicts: [] }) })
    // The first upcoming hour that is not a Hub closure, so only the cap can refuse a create.
    const slot = [...Array(30).keys()].map(day => new Date(Date.now() + (day + 1) * 86400000))
      .map(start => ({ startTime: start.toISOString(), endTime: new Date(+start + 3600000).toISOString() }))
      .find(range => !rangeOverlapsClosure(range.startTime, range.endTime))
    const create = (amenityId) => handlers.create_booking({ uid: 'owner', hash: 'hash' },
      { ...slot, amenityId, requestId: amenityId })
    const results = await Promise.allSettled(desks.map(create))
    assert.ok(race.racersMet, 'every create read the quota in a transaction')
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 2)
    for (const r of results.filter(r => r.status === 'rejected')) assert.match(r.reason.message, /bookings a day/)
    assert.equal((await db.collection('bookings').get()).size, 2)
    assert.equal((await db.collection('mcpMemberQuotas').doc('owner').get()).get('creates'), MCP_DAILY_CREATE_LIMIT)
  })
})
