import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore'
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { createBookingTools } = require('./mcpBookings')
const { hubDay, MCP_DAILY_CREATE_LIMIT } = require('./mcpQuota')
const { registerClient } = require('./oauth/register')
const { authorize } = require('./oauth/authorize')
const { createConsentService } = require('./oauth/consent')
const { token, validateAccessToken } = require('./oauth/token')
const { s256 } = require('./oauth/util')
const { RESOURCE } = require('./oauth/config')
const { rangeOverlapsClosure } = require('./hubClosures')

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
const startOauth = async (db) => {
  const client = (await registerClient(db, { redirect_uris: [CLAUDE], client_name: 'Claude' }, { ip: '1.2.3.4' })).body
  const started = await authorize(db, { response_type: 'code', client_id: client.client_id, redirect_uri: CLAUDE,
    code_challenge: s256(verifier), code_challenge_method: 'S256', resource: RESOURCE, scope: 'bookings', state: 's' })
  const request = new URL(started.location).searchParams.get('request')
  const browser = /^__session=([a-f0-9]{64});/.exec(started.headers['Set-Cookie'])[1]
  const consent = createConsentService(db, { getUser: async () => ({}) }, async () => {})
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

test('two concurrent approvals of one consent request create one grant and one code', emulated, async () => {
  await withDb('oauth-consent-race', async (db) => {
    const { approve } = await startOauth(db)
    const results = await Promise.allSettled([approve(), approve()])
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
    const responses = await Promise.all([exchange(db, clientId, code), exchange(db, clientId, code)])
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
    const responses = await Promise.all([refresh(db, clientId, refreshToken), refresh(db, clientId, refreshToken)])
    assert.equal(issued(responses).length, 1)
    assert.equal(responses.find(r => r.status !== 200).body.error, 'invalid_grant')
    assert.equal(await liveAccessTokens(db, [first, ...responses]), 0)
    const unrotated = await db.collection('oauthTokens').where('type', '==', 'refresh').where('rotatedAt', '==', null).get()
    assert.equal(unrotated.size, 0)
    assert.equal((await onlyGrant(db)).revoked, true)
  })
})

test('concurrent MCP creates for one member stop at the daily cap', emulated, async () => {
  await withDb('mcp-daily-cap-race', async (db) => {
    await db.collection('members').doc('owner').set({ displayName: 'Test', company: 'Hub', jobTitle: 'Builder' })
    await db.collection('mcpTokens').doc('hash').set({ uid: 'owner', expiresAt: Date.now() + 60000 })
    // One desk per create, so the per-amenity booking lock can't serialize them.
    const desks = ['desk1', 'desk2', 'desk3']
    for (const id of desks) await db.collection('amenities').doc(id).set({ type: 'desk', capacity: 1 })
    await db.collection('mcpMemberQuotas').doc('owner').set({ day: hubDay(Date.now()), creates: MCP_DAILY_CREATE_LIMIT - 2 })
    const handlers = createBookingTools(db, { isWithinAmenityHours: () => true,
      computeBookingAvailability: async () => ({ hasConflicts: false, conflicts: [] }) })
    // The first upcoming hour that is not a Hub closure, so only the cap can refuse a create.
    const slot = [...Array(30).keys()].map(day => new Date(Date.now() + (day + 1) * 86400000))
      .map(start => ({ startTime: start.toISOString(), endTime: new Date(+start + 3600000).toISOString() }))
      .find(range => !rangeOverlapsClosure(range.startTime, range.endTime))
    const create = (amenityId) => handlers.create_booking({ uid: 'owner', hash: 'hash' },
      { ...slot, amenityId, requestId: amenityId })
    const results = await Promise.allSettled(desks.map(create))
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 2)
    for (const r of results.filter(r => r.status === 'rejected')) assert.match(r.reason.message, /bookings a day/)
    assert.equal((await db.collection('bookings').get()).size, 2)
    assert.equal((await db.collection('mcpMemberQuotas').doc('owner').get()).get('creates'), MCP_DAILY_CREATE_LIMIT)
  })
})
