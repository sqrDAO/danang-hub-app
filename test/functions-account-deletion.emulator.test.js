// deleteMemberAccount (functions/callables.js, logic in
// functions/accountDeletion.js), run for real in the Functions emulator.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { connect, findEmulators, hubTime, uniqueId } from './helpers/emulators.js'

const emulators = await findEmulators()

if (!emulators) {
  test.skip('Functions emulator tests require npm run test:emulators')
} else {
  const { db, auth, bucket, signIn, call } = connect(emulators)
  let adminToken

  before(async () => {
    const adminUid = uniqueId('admin')
    await db.collection('members').doc(adminUid).set({ membershipType: 'admin' })
    adminToken = await signIn(adminUid)
  })

  after(() => db.terminate())

  // A member with a profile, an avatar, a past and an upcoming booking, and
  // per-uid docs: everything the deletion removes or anonymizes.
  const seedMember = async () => {
    const uid = uniqueId('member')
    await auth.createUser({ uid })
    await db.collection('members').doc(uid).set({ membershipType: 'member', displayName: 'Test Member' })
    await bucket.file(`members/${uid}/avatar/photo.png`).save('png', { contentType: 'image/png' })
    const past = db.collection('bookings').doc(uniqueId('past'))
    const upcoming = db.collection('bookings').doc(uniqueId('upcoming'))
    await past.set({ memberId: uid, amenityId: 'desk-x', status: 'completed', startTime: hubTime('2020-03-02', 9), endTime: hubTime('2020-03-02', 12) })
    await upcoming.set({ memberId: uid, amenityId: 'desk-x', status: 'approved', startTime: hubTime('2030-03-04', 9), endTime: hubTime('2030-03-04', 12) })
    await db.collection('mcpMemberQuotas').doc(uid).set({ count: 1 })
    const notice = await db.collection('notifications').add({ userId: uid, type: 'test', read: false })
    return { uid, past, upcoming, notice }
  }

  test('removes the member and anonymizes their bookings', async () => {
    const { uid, past, upcoming, notice } = await seedMember()
    const res = await call('deleteMemberAccount', { uid }, adminToken)
    assert.equal(res.result?.deleted, true, JSON.stringify(res))

    assert.equal((await db.collection('members').doc(uid).get()).exists, false)
    await assert.rejects(auth.getUser(uid), { code: 'auth/user-not-found' })
    const [files] = await bucket.getFiles({ prefix: `members/${uid}/` })
    assert.equal(files.length, 0)
    assert.equal((await db.collection('mcpMemberQuotas').doc(uid).get()).exists, false)
    assert.equal((await notice.get()).exists, false)

    const pastAfter = (await past.get()).data()
    assert.equal(pastAfter.memberId, 'deleted-member')
    assert.equal(pastAfter.status, 'completed')
    const upcomingAfter = (await upcoming.get()).data()
    assert.equal(upcomingAfter.memberId, 'deleted-member')
    assert.equal(upcomingAfter.status, 'cancelled')
    assert.equal(upcomingAfter.cancelledReason, 'account-deleted')

    const log = await db.collection('accountDeletions').where('counts.bookings', '==', 2).get()
    assert.equal(log.empty, false)
  })

  test('refuses a caller who is not an admin', async () => {
    const { uid } = await seedMember()
    const memberToken = await signIn(uniqueId('member'))
    const res = await call('deleteMemberAccount', { uid }, memberToken)
    assert.equal(res.error.status, 'PERMISSION_DENIED')
    assert.equal((await db.collection('members').doc(uid).get()).exists, true)
  })
}
