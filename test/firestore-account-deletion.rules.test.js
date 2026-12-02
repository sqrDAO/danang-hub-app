import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = require('firebase-admin/app')
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore')
const { createAccountDeletion, DELETED_MEMBER_ID, ACCOUNT_DELETED_REASON } = require('./accountDeletion')
const { getCancellationNotice } = require('./bookingNotifications')

const emulator = { skip: !process.env.FIRESTORE_EMULATOR_HOST }
const UID = 'sol_Member111'
const NOW = Date.parse('2026-12-02T03:00:00Z')
const at = (hours) => Timestamp.fromMillis(NOW + hours * 3600000)

// Every place the member's uid can live, plus neighbours that must survive.
const seed = async (db) => {
  const set = (path, data) => db.doc(path).set(data)
  await Promise.all([
    set('members/admin', { membershipType: 'admin' }),
    set(`members/${UID}`, { displayName: 'Lan', email: 'lan@example.com', membershipType: 'member' }),
    set('members/other', { displayName: 'Other', membershipType: 'member' }),
    set('bookings/past', { memberId: UID, amenityId: 'desk', status: 'completed', startTime: at(-48), endTime: at(-44) }),
    set('bookings/next', { memberId: UID, amenityId: 'room', status: 'approved', startTime: at(24), endTime: at(26) }),
    set('bookings/pending', { memberId: UID, amenityId: 'room', status: 'pending', startTime: at(30), endTime: at(31), source: 'mcp' }),
    set('bookings/others', { memberId: 'other', amenityId: 'room', status: 'approved', startTime: at(24), endTime: at(26) }),
    set('events/attending', { organizerId: 'other', status: 'approved', attendees: [UID, 'other'], waitlist: [] }),
    set('events/waiting', { organizerId: 'other', status: 'approved', attendees: ['other'], waitlist: [UID] }),
    set('events/hosted', { organizerId: UID, organizerDisplayName: 'Lan', status: 'approved', attendees: ['other'] }),
    set('oauthGrants/g1', { uid: UID, clientId: 'c' }),
    set('oauthTokens/t1', { uid: UID, grantId: 'g1' }),
    set('oauthCodes/k1', { uid: UID, grantId: 'g1' }),
    set('oauthGrants/g2', { uid: 'other', clientId: 'c' }),
    set('mcpTokens/h1', { uid: UID }),
    set(`mcpTokenOwners/${UID}`, { uid: UID, hash: 'h1' }),
    set(`mcpMemberQuotas/${UID}`, { count: 1 }),
    set(`importRateLimits/${UID}`, { count: 1 }),
    set('nonces/Member111', { nonce: 'n' }),
    set('notifications/n1', { userId: UID, read: false }),
    set('notifications/n2', { userId: 'other', read: false }),
    set(`push_notifications/booking_${UID}_x`, { recipientId: UID }),
    set(`push_tokens/${UID}`, { updatedAt: 'x' }),
    set(`push_tokens/${UID}/devices/d1`, { token: 't', platform: 'web' }),
  ])
}

const fakes = () => {
  const calls = { authDeleted: [], storagePrefixes: [] }
  const auth = { deleteUser: async (uid) => { calls.authDeleted.push(uid) } }
  const bucket = { deleteFiles: async ({ prefix }) => { calls.storagePrefixes.push(prefix) } }
  return { calls, auth, bucket }
}

const withDb = async (name, run) => {
  const app = initializeApp({ projectId: `demo-${name}` }, name)
  const db = getFirestore(app)
  try { await run(db) } finally { await deleteApp(app) }
}

test('deleteMemberAccount removes the member and keeps anonymous history', emulator, async () => {
  await withDb('account-deletion', async (db) => {
    await seed(db)
    const { calls, auth, bucket } = fakes()
    const service = createAccountDeletion({ db, auth, bucket, FieldValue })
    const result = await service.deleteMemberAccount('admin', UID, NOW)
    assert.equal(result.deleted, true)

    const exists = async (path) => (await db.doc(path).get()).exists
    for (const path of [`members/${UID}`, 'oauthGrants/g1', 'oauthTokens/t1', 'oauthCodes/k1',
      'mcpTokens/h1', `mcpTokenOwners/${UID}`, `mcpMemberQuotas/${UID}`, `importRateLimits/${UID}`,
      'nonces/Member111', 'notifications/n1', `push_notifications/booking_${UID}_x`,
      `push_tokens/${UID}`, `push_tokens/${UID}/devices/d1`]) {
      assert.equal(await exists(path), false, `${path} should be deleted`)
    }
    for (const path of ['members/other', 'oauthGrants/g2', 'notifications/n2', 'bookings/others']) {
      assert.equal(await exists(path), true, `${path} should stay`)
    }

    const booking = async (id) => (await db.doc(`bookings/${id}`).get()).data()
    const past = await booking('past')
    assert.equal(past.memberId, DELETED_MEMBER_ID)
    assert.equal(past.status, 'completed')
    assert.equal(past.amenityId, 'desk')
    assert.ok(past.anonymizedAt)
    for (const id of ['next', 'pending']) {
      const upcoming = await booking(id)
      assert.equal(upcoming.memberId, DELETED_MEMBER_ID)
      assert.equal(upcoming.status, 'cancelled')
      assert.equal(upcoming.cancelledReason, ACCOUNT_DELETED_REASON)
    }
    assert.equal((await booking('others')).status, 'approved')
    assert.equal((await db.collection('bookings').where('memberId', '==', UID).get()).size, 0)

    const event = async (id) => (await db.doc(`events/${id}`).get()).data()
    assert.deepEqual((await event('attending')).attendees, ['other'])
    assert.deepEqual((await event('waiting')).waitlist, [])
    const hosted = await event('hosted')
    assert.equal(hosted.organizerId, UID)
    assert.equal(hosted.organizerDisplayName, 'Lan')

    assert.deepEqual(calls.authDeleted, [UID])
    assert.deepEqual(calls.storagePrefixes, [`members/${UID}/`])

    const audits = await db.collection('accountDeletions').get()
    assert.equal(audits.size, 1)
    const audit = audits.docs[0].data()
    assert.equal(audit.deletedBy, 'admin')
    assert.match(audit.uidHash, /^[a-f0-9]{64}$/)
    assert.ok(!JSON.stringify(audit).includes(UID), 'audit must not hold the uid')
    assert.equal(audit.counts.bookings, 3)
  })
})

test('deleteMemberAccount is admin-only and refuses self-deletion', emulator, async () => {
  await withDb('account-deletion-guard', async (db) => {
    await seed(db)
    const { calls, auth, bucket } = fakes()
    const service = createAccountDeletion({ db, auth, bucket, FieldValue })
    await assert.rejects(service.deleteMemberAccount('other', UID, NOW), { code: 'permission-denied' })
    await assert.rejects(service.deleteMemberAccount(null, UID, NOW), { code: 'unauthenticated' })
    await assert.rejects(service.deleteMemberAccount('admin', 'admin', NOW), { code: 'failed-precondition' })
    await assert.rejects(service.deleteMemberAccount('admin', 'a/b', NOW), { code: 'invalid-argument' })
    assert.equal((await db.doc(`members/${UID}`).get()).exists, true)
    assert.deepEqual(calls.authDeleted, [])
  })
})

test('deleteMemberAccount tolerates an Auth user that is already gone', emulator, async () => {
  await withDb('account-deletion-noauth', async (db) => {
    await seed(db)
    const auth = { deleteUser: async () => { throw Object.assign(new Error('gone'), { code: 'auth/user-not-found' }) } }
    const service = createAccountDeletion({ db, auth, bucket: null, FieldValue })
    assert.equal((await service.deleteMemberAccount('admin', UID, NOW)).deleted, true)
  })
})

test('an account-deleted cancellation sends the member no notice', () => {
  assert.equal(getCancellationNotice({ status: 'approved' },
    { status: 'cancelled', cancelledReason: ACCOUNT_DELETED_REASON }), null)
})

test('clients cannot read or write the deletion audit', emulator, async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-account-deletion-rules',
    firestore: { rules: await readFile('firestore.rules', 'utf8') } })
  try {
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), 'members/admin'), { membershipType: 'admin' })
      await setDoc(doc(c.firestore(), 'accountDeletions/a1'), { deletedBy: 'admin' })
    })
    for (const c of [env.authenticatedContext('admin'), env.authenticatedContext('other'), env.unauthenticatedContext()]) {
      await assertFails(getDoc(doc(c.firestore(), 'accountDeletions/a1')))
      await assertFails(setDoc(doc(c.firestore(), 'accountDeletions/a2'), { deletedBy: 'x' }))
    }
  } finally { await env.cleanup() }
})
