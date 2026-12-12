import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp, deleteApp } = require('firebase-admin/app')
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore')
const { createAccountDeletion, nonceIds, bannerPath, DELETED_MEMBER_ID, ACCOUNT_DELETED_REASON } = require('../functions/accountDeletion')
const { getCancellationNotice } = require('../functions/bookingNotifications')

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
    set(`bookings/pd_${UID}_desk_20261201`, { memberId: UID, amenityId: 'desk', status: 'completed', planType: 'partner-desk', planGroupId: `partner_${UID}`, startTime: at(-26), endTime: at(-18) }),
    set('bookings/plan', { memberId: UID, amenityId: 'desk', status: 'completed', planType: 'fixed-desk', planGroupId: `partner_${UID}_x`, startTime: at(-50), endTime: at(-42) }),
    set('events/attending', { organizerId: 'other', status: 'approved', date: at(48), duration: 60, attendees: [UID, 'other'], waitlist: [] }),
    set('events/waiting', { organizerId: 'other', status: 'approved', date: at(48), duration: 60, attendees: ['other'], waitlist: [UID] }),
    set('events/past', { organizerId: 'other', status: 'approved', date: at(-48), duration: 60, attendees: [UID, DELETED_MEMBER_ID], waitlist: ['other', UID] }),
    set('events/hosted', { organizerId: UID, organizerDisplayName: 'Lan', organizerPhotoURL: `https://x/o/members%2F${UID}%2Favatar.png`, status: 'approved', date: at(72), attendees: ['other'] }),
    set('events/hosted-past', { organizerId: UID, status: 'approved', date: at(-72), duration: 60, attendees: [UID, 'other'], waitlist: [], organizerPhotoURL: 'https://lh3.googleusercontent.com/a/photo' }),
    set('events/revised', { organizerId: UID, organizerDisplayName: 'Lan', status: 'pending', everApproved: true, date: at(72) }),
    set('events/draft', { organizerId: UID, organizerDisplayName: 'Lan', status: 'pending', everApproved: false, date: at(72), bannerUrl: 'https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/events%2Fbanners%2F1700-draft.png?alt=media&token=t' }),
    set('notifications/admin-booking', { userId: 'admin', bookingId: 'next', memberName: 'Lan' }),
    set('notifications/admin-event', { userId: 'admin', eventId: 'draft', organizerName: 'Lan' }),
    set('notifications/admin-other', { userId: 'admin', bookingId: 'others', memberName: 'Other' }),
    set('oauthGrants/g1', { uid: UID, clientId: 'c' }),
    set('oauthTokens/t1', { uid: UID, grantId: 'g1' }),
    set('oauthCodes/k1', { uid: UID, grantId: 'g1' }),
    set('oauthGrants/g2', { uid: 'other', clientId: 'c' }),
    set('mcpTokens/h1', { uid: UID }),
    set(`mcpTokenOwners/${UID}`, { uid: UID, hash: 'h1' }),
    set(`mcpMemberQuotas/${UID}`, { count: 1 }),
    set(`importRateLimits/${UID}`, { count: 1 }),
    set('nonces/Member111', { nonce: 'n' }),
    set('nonces/0123456789abcdef0123456789abcdef', { uid: UID, nonce: 'n' }),
    set('nonces/fedcba9876543210fedcba9876543210', { uid: 'other', nonce: 'n' }),
    set('notifications/n1', { userId: UID, read: false }),
    set('notifications/n2', { userId: 'other', read: false }),
    set(`push_notifications/booking_${UID}_x`, { recipientId: UID }),
    set(`push_tokens/${UID}`, { updatedAt: 'x' }),
    set(`push_tokens/${UID}/devices/d1`, { token: 't', platform: 'web' }),
  ])
}

const fakes = () => {
  const calls = { authDeleted: [], authLocked: [], storagePrefixes: [], storageFiles: [] }
  const auth = {
    updateUser: async (uid, { disabled }) => { if (disabled) calls.authLocked.push(`disabled:${uid}`) },
    revokeRefreshTokens: async (uid) => { calls.authLocked.push(`revoked:${uid}`) },
    deleteUser: async (uid) => { calls.authDeleted.push(uid) },
  }
  const bucket = {
    deleteFiles: async ({ prefix }) => { calls.storagePrefixes.push(prefix) },
    file: (path) => ({ delete: async () => { calls.storageFiles.push(path) } }),
  }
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
      'nonces/Member111', 'nonces/0123456789abcdef0123456789abcdef', 'notifications/n1', `push_notifications/booking_${UID}_x`,
      `push_tokens/${UID}`, `push_tokens/${UID}/devices/d1`, `bookings/pd_${UID}_desk_20261201`,
      'events/draft', 'notifications/admin-booking', 'notifications/admin-event']) {
      assert.equal(await exists(path), false, `${path} should be deleted`)
    }
    for (const path of ['members/other', 'oauthGrants/g2', 'nonces/fedcba9876543210fedcba9876543210', 'notifications/n2', 'bookings/others',
      'notifications/admin-other', 'events/revised']) {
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
    assert.equal((await booking('plan')).planGroupId, `partner_${DELETED_MEMBER_ID}_x`)
    assert.equal((await db.collection('bookings').where('memberId', '==', UID).get()).size, 0)

    const event = async (id) => (await db.doc(`events/${id}`).get()).data()
    assert.deepEqual((await event('attending')).attendees, ['other'])
    assert.deepEqual((await event('waiting')).waitlist, [])
    assert.deepEqual((await event('past')).attendees, [DELETED_MEMBER_ID, DELETED_MEMBER_ID], 'ended events keep their counts')
    assert.deepEqual((await event('past')).waitlist, ['other', DELETED_MEMBER_ID])
    const hosted = await event('hosted')
    assert.equal(hosted.organizerId, DELETED_MEMBER_ID)
    assert.equal(hosted.organizerDisplayName, 'Lan')
    assert.equal(hosted.organizerPhotoURL, null, 'a photo URL holding the uid goes')
    const hostedPast = await event('hosted-past')
    assert.equal(hostedPast.organizerId, DELETED_MEMBER_ID)
    assert.equal(hostedPast.organizerDisplayName, 'Lan', 'an older event gets the name from the profile')
    assert.equal(hostedPast.organizerPhotoURL, 'https://lh3.googleusercontent.com/a/photo')
    assert.deepEqual(hostedPast.attendees, [DELETED_MEMBER_ID, 'other'])
    assert.equal((await event('revised')).organizerId, DELETED_MEMBER_ID)

    assert.deepEqual(calls.authDeleted, [UID])
    assert.deepEqual(calls.authLocked, [`disabled:${UID}`, `revoked:${UID}`])
    assert.deepEqual(calls.storagePrefixes, [`members/${UID}/`])
    assert.deepEqual(calls.storageFiles, ['events/banners/1700-draft.png'])

    const audits = await db.collection('accountDeletions').get()
    assert.equal(audits.size, 1)
    const audit = audits.docs[0].data()
    assert.equal(audit.deletedBy, 'admin')
    assert.equal(audit.uidHash, undefined, 'no reversible hash of the uid')
    assert.ok(!JSON.stringify(audit).includes(UID), 'audit must not hold the uid')
    assert.equal(audit.counts.bookings, 5)
    assert.equal(audit.counts.unpublishedEvents, 1)
    assert.equal(audit.counts.endedEvents, 2)
    assert.equal(audit.counts.hostedEvents, 3)

    // Nothing left that names the uid, in a field or a doc id.
    for (const collection of ['bookings', 'events', 'notifications', 'oauthGrants', 'mcpTokens', 'push_notifications']) {
      const docs = (await db.collection(collection).get()).docs
      const leaks = docs.filter((d) => d.id.includes(UID) ||
        JSON.stringify(d.data()).includes(UID))
      assert.deepEqual(leaks.map((d) => d.id), [], `${collection} still names the uid`)
    }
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
    assert.deepEqual(calls.authLocked, [], 'a refused call locks nobody out')
  })
})

test('deleteMemberAccount tolerates an Auth user that is already gone', emulator, async () => {
  await withDb('account-deletion-noauth', async (db) => {
    await seed(db)
    const gone = async () => { throw Object.assign(new Error('gone'), { code: 'auth/user-not-found' }) }
    const auth = { updateUser: gone, revokeRefreshTokens: gone, deleteUser: gone }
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

test('a failed write stops the deletion before the profile and Auth user go', emulator, async () => {
  await withDb('account-deletion-failure', async (db) => {
    await seed(db)
    const { calls, auth, bucket } = fakes()
    const failing = new Proxy(db, { get: (target, key) => key === 'bulkWriter'
      ? () => {
          const real = target.bulkWriter()
          return new Proxy(real, { get: (w, k) => k === 'update'
            ? () => Promise.reject(Object.assign(new Error('boom'), { code: 14 }))
            : (typeof w[k] === 'function' ? w[k].bind(w) : w[k]) })
        }
      : (typeof target[key] === 'function' ? target[key].bind(target) : target[key]) })
    const service = createAccountDeletion({ db: failing, auth, bucket, FieldValue })
    await assert.rejects(service.deleteMemberAccount('admin', UID, NOW), { code: 'internal' })
    assert.equal((await db.doc(`members/${UID}`).get()).exists, true)
    assert.deepEqual(calls.authDeleted, [])
    assert.deepEqual(calls.authLocked, [`disabled:${UID}`, `revoked:${UID}`], 'locked out before any write')
    assert.equal((await db.collection('accountDeletions').get()).size, 0)
    // A second, working run completes the deletion.
    await createAccountDeletion({ db, auth, bucket, FieldValue }).deleteMemberAccount('admin', UID, NOW)
    assert.equal((await db.doc(`members/${UID}`).get()).exists, false)
  })
})

test('a doc that vanished mid-deletion does not stop deleteMemberAccount', emulator, async () => {
  await withDb('account-deletion-vanished', async (db) => {
    await seed(db)
    const { auth, bucket } = fakes()
    let injected = false
    const vanishing = new Proxy(db, { get: (target, key) => key === 'bulkWriter'
      ? () => {
          const real = target.bulkWriter()
          return new Proxy(real, { get: (w, k) => k === 'update'
            ? (...args) => {
                if (!injected) {
                  injected = true
                  return Promise.reject(Object.assign(new Error('gone'), { code: 5 }))
                }
                return w.update(...args)
              }
            : (typeof w[k] === 'function' ? w[k].bind(w) : w[k]) })
        }
      : (typeof target[key] === 'function' ? target[key].bind(target) : target[key]) })
    const result = await createAccountDeletion({ db: vanishing, auth, bucket, FieldValue }).deleteMemberAccount('admin', UID, NOW)
    assert.equal(result.deleted, true)
    assert.equal((await db.doc(`members/${UID}`).get()).exists, false)
  })
})

test('only banners the app uploaded map to a Storage path', () => {
  assert.equal(bannerPath('https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/events%2Fbanners%2F1700-draft.png?alt=media&token=t'), 'events/banners/1700-draft.png')
  assert.equal(bannerPath('https://images.lumacdn.com/cover.jpg'), null)
  assert.equal(bannerPath('https://x/o/members%2Fu%2Favatar.png'), null)
  assert.equal(bannerPath('https://x/o/events%2Fbanners%2F..%2Fother'), null)
  assert.equal(bannerPath(undefined), null)
})

test('address-keyed wallet nonces are found under the address as the client sent it', () => {
  assert.deepEqual(nonceIds('sol_Abc'), ['Abc'])
  assert.deepEqual(nonceIds('eth_0x52908400098527886e0f7030069857d2e4169ee7'),
    ['0x52908400098527886e0f7030069857d2e4169ee7', '0x52908400098527886E0F7030069857D2E4169EE7'])
  assert.deepEqual(nonceIds('abc123'), [])
})
