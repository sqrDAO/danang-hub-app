// autoApproveDeskBooking (functions/triggers.js) and checkBookingConflicts
// (functions/callables.js), run for real in the Functions emulator.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { connect, findEmulators, hubTime, uniqueId, waitFor } from './helpers/emulators.js'

const emulators = await findEmulators()

// 2030-03-04 is a Monday, past every Hub closure listed today.
const DAY = '2030-03-04'

if (!emulators) {
  test.skip('Functions emulator tests require npm run test:emulators')
} else {
  const { db, signIn, call } = connect(emulators)

  const addDesk = async (overrides = {}) => {
    const id = uniqueId('desk')
    await db.collection('amenities').doc(id).set({
      name: id, type: 'desk', capacity: 1, startHour: 9, endHour: 18,
      availableDays: [1, 2, 3, 4, 5], ...overrides
    })
    return id
  }

  const addBooking = async (fields) => {
    const ref = db.collection('bookings').doc(uniqueId('booking'))
    await ref.set({
      memberId: uniqueId('member'), status: 'pending',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      ...fields
    })
    return ref
  }

  const settledStatus = (ref) => waitFor(async () => {
    const status = (await ref.get()).get('status')
    return status !== 'pending' && status
  })

  // A booking left for review gets an admin notice once the trigger is done.
  const leftForReview = (ref) => waitFor(async () => {
    const notices = await db.collection('notifications')
      .where('bookingId', '==', ref.id).where('type', '==', 'booking_pending_review').get()
    return !notices.empty
  })

  before(async () => {
    await db.collection('members').doc('emulator-admin').set({ membershipType: 'admin' })
  })

  after(() => db.terminate())

  describe('autoApproveDeskBooking', () => {
    test('approves a single desk booking with a free seat', async () => {
      const amenityId = await addDesk()
      const ref = await addBooking({ amenityId, startTime: hubTime(DAY, 9), endTime: hubTime(DAY, 12) })
      assert.equal(await settledStatus(ref), 'approved')
    })

    test('cancels a booking past the 40-hour monthly desk limit', async () => {
      const memberId = uniqueId('member')
      const otherDesk = await addDesk()
      // Five approved 8-hour days use up the member's 40 hours in March.
      for (const day of ['2030-03-11', '2030-03-12', '2030-03-13', '2030-03-14', '2030-03-15']) {
        await addBooking({ memberId, amenityId: otherDesk, status: 'approved', startTime: hubTime(day, 9), endTime: hubTime(day, 17) })
      }
      const amenityId = await addDesk()
      const ref = await addBooking({ memberId, amenityId, startTime: hubTime(DAY, 9), endTime: hubTime(DAY, 10) })
      assert.equal(await settledStatus(ref), 'cancelled')
      assert.equal((await ref.get()).get('cancelledReason'), 'monthly-hours-limit')
    })

    test('leaves a booking pending when the desk is full', async () => {
      const amenityId = await addDesk()
      await addBooking({ amenityId, status: 'approved', startTime: hubTime(DAY, 9), endTime: hubTime(DAY, 12) })
      const ref = await addBooking({ amenityId, startTime: hubTime(DAY, 10), endTime: hubTime(DAY, 11) })
      await leftForReview(ref)
      assert.equal((await ref.get()).get('status'), 'pending')
    })

    test('leaves a booking outside the desk hours pending', async () => {
      const amenityId = await addDesk()
      const ref = await addBooking({ amenityId, startTime: hubTime(DAY, 17), endTime: hubTime(DAY, 20) })
      await leftForReview(ref)
      assert.equal((await ref.get()).get('status'), 'pending')
    })

    test('leaves a Fixed Desk plan day for an admin', async () => {
      const amenityId = await addDesk()
      const ref = await addBooking({ amenityId, planType: 'fixed-desk', planGroupId: uniqueId('plan'), startTime: hubTime(DAY, 9), endTime: hubTime(DAY, 18) })
      await leftForReview(ref)
      assert.equal((await ref.get()).get('status'), 'pending')
    })
  })

  describe('checkBookingConflicts', () => {
    let token
    before(async () => { token = await signIn(uniqueId('caller')) })

    const check = (amenityId, start, end) => call('checkBookingConflicts', {
      amenityId, startTime: start.toDate().toISOString(), endTime: end.toDate().toISOString()
    }, token)

    test('rejects an unauthenticated call', async () => {
      const amenityId = await addDesk()
      const res = await call('checkBookingConflicts', {
        amenityId, startTime: hubTime(DAY, 9).toDate().toISOString(), endTime: hubTime(DAY, 10).toDate().toISOString()
      })
      assert.equal(res.error.status, 'UNAUTHENTICATED')
    })

    test('reports a free slot as free', async () => {
      const amenityId = await addDesk()
      const res = await check(amenityId, hubTime(DAY, 9), hubTime(DAY, 10))
      assert.deepEqual(res.result, { hasConflicts: false })
    })

    test('reports an overlap on a single-seat desk', async () => {
      const amenityId = await addDesk()
      await addBooking({ amenityId, status: 'approved', startTime: hubTime(DAY, 9), endTime: hubTime(DAY, 12) })
      const res = await check(amenityId, hubTime(DAY, 11), hubTime(DAY, 13))
      assert.deepEqual(res.result, { hasConflicts: true })
    })

    test('allows an overlap while a shared desk has seats left', async () => {
      const amenityId = await addDesk({ capacity: 2 })
      await addBooking({ amenityId, status: 'approved', startTime: hubTime(DAY, 9), endTime: hubTime(DAY, 12) })
      const res = await check(amenityId, hubTime(DAY, 10), hubTime(DAY, 11))
      assert.deepEqual(res.result, { hasConflicts: false })
    })

    const refusals = [
      // 2027-01-01 is a listed Hub closure (New Year).
      ['a Hub closure', '2027-01-01', 9, 10],
      ['a slot outside opening hours', DAY, 17, 19],
      // 2030-03-09 is a Saturday.
      ['a day the desk is closed', '2030-03-09', 9, 10]
    ]
    for (const [name, day, from, to] of refusals) {
      test(`refuses ${name} as slot-unavailable`, async () => {
        const amenityId = await addDesk()
        const res = await check(amenityId, hubTime(day, from), hubTime(day, to))
        assert.equal(res.error.status, 'INVALID_ARGUMENT')
        assert.deepEqual(res.error.details, { reason: 'slot-unavailable' })
      })
    }
  })
}
