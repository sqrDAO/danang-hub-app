import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing'
import { deleteField, doc, setDoc, updateDoc } from 'firebase/firestore'

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST)
const projectId = process.env.GCLOUD_PROJECT || 'danang-hub-booking-fields-rules'
let testEnv

const booking = (overrides = {}) => ({
  memberId: 'member-a',
  amenityId: 'desk-1',
  status: 'pending',
  startTime: new Date('2030-01-01T02:00:00.000Z'),
  endTime: new Date('2030-01-01T10:00:00.000Z'),
  ...overrides
})

const without = (key) => {
  const data = booking()
  delete data[key]
  return data
}

const seed = async (path, id, data) => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path, id), data)
  })
}

const memberDb = () => testEnv.authenticatedContext('member-a').firestore()

if (!hasEmulator) {
  test.skip('Firestore rules tests require FIRESTORE_EMULATOR_HOST')
} else {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId,
      firestore: { rules: await readFile('firestore.rules', 'utf8') }
    })
    await seed('members', 'admin-a', { membershipType: 'admin' })
    await seed('amenities', 'desk-1', { type: 'desk', capacity: 8 })
  })

  after(async () => testEnv.cleanup())

  test('a plain member booking can still be created', async () => {
    await assertSucceeds(setDoc(doc(memberDb(), 'bookings', 'plain'), booking()))
  })

  test('a booking needs a real time range of at most a day', async () => {
    const adminDb = testEnv.authenticatedContext('admin-a').firestore()
    const start = new Date('2030-01-02T02:00:00.000Z')
    const bad = [
      without('startTime'),
      without('endTime'),
      booking({ startTime: '2030-01-02T02:00:00.000Z' }),
      booking({ endTime: 1893549600000 }),
      booking({ endTime: null }),
      booking({ startTime: start, endTime: start }),
      booking({ startTime: start, endTime: new Date('2030-01-02T01:00:00.000Z') })
    ]
    for (const [i, data] of bad.entries()) {
      await assertFails(setDoc(doc(memberDb(), 'bookings', `bad-time-${i}`), data))
      await assertFails(setDoc(doc(adminDb, 'bookings', `bad-time-admin-${i}`), data))
    }
    const twoDays = booking({ startTime: start, endTime: new Date('2030-01-04T02:00:00.000Z') })
    await assertFails(setDoc(doc(memberDb(), 'bookings', 'too-long'), twoDays))
    await assertSucceeds(setDoc(doc(adminDb, 'bookings', 'admin-long'), twoDays))
    const fullDay = booking({ startTime: start, endTime: new Date('2030-01-03T02:00:00.000Z') })
    await assertSucceeds(setDoc(doc(memberDb(), 'bookings', 'full-day'), fullDay))
  })

  test('a legacy booking without times can still be cancelled or reviewed', async () => {
    const adminDb = testEnv.authenticatedContext('admin-a').firestore()
    const legacy = without('endTime')
    await seed('bookings', 'legacy-own', legacy)
    await seed('bookings', 'legacy-admin', legacy)
    await assertSucceeds(updateDoc(doc(memberDb(), 'bookings', 'legacy-own'), { status: 'cancelled' }))
    await assertSucceeds(updateDoc(doc(adminDb, 'bookings', 'legacy-admin'), { status: 'cancelled' }))
  })

  test('only the server can assign or remove booking source attribution', async () => {
    const adminDb = testEnv.authenticatedContext('admin-a').firestore()
    await seed('bookings', 'portal-source', booking())
    await seed('bookings', 'mcp-source', booking({ source: 'mcp' }))
    for (const db of [memberDb(), adminDb]) {
      await assertFails(setDoc(doc(db, 'bookings', 'claimed-source'), booking({ source: 'mcp' })))
      await assertFails(updateDoc(doc(db, 'bookings', 'portal-source'), { source: 'mcp' }))
      await assertFails(updateDoc(doc(db, 'bookings', 'mcp-source'), { source: deleteField() }))
    }
    await assertSucceeds(updateDoc(doc(adminDb, 'bookings', 'mcp-source'), { status: 'approved' }))
  })

  // These are written only by admins or the server; set at create they would
  // pass for the server's own marks.
  for (const field of ['cancelledReason', 'rejectionReason', 'limitHoursLeft', 'limitMonth', 'partnerId', 'checkInTime', 'checkOutTime']) {
    test(`members cannot create a booking with ${field}`, async () => {
      const value = field === 'limitHoursLeft' ? 4 : 'x'
      await assertFails(setDoc(doc(memberDb(), 'bookings', `with-${field}`), booking({ [field]: value })))
    })
  }

  test('members cannot create a booking at a Partner Desk sync id', async () => {
    await assertFails(setDoc(doc(memberDb(), 'bookings', 'pd_member-a_desk-1_20300101'), booking()))
  })

  test("members cannot create a booking in a Partner Desk sync's plan group", async () => {
    await assertFails(setDoc(doc(memberDb(), 'bookings', 'in-sync-group'),
      booking({ planType: 'fixed-desk', planGroupId: 'partner_member-a' })))
  })

  test('members can still create a Fixed Desk day in their own plan group', async () => {
    await assertSucceeds(setDoc(doc(memberDb(), 'bookings', 'own-plan'),
      booking({ planType: 'fixed-desk', planGroupId: 'plan-1', planPeriod: 'weekly' })))
  })

  test('admins may still create at any id with any field', async () => {
    const adminDb = testEnv.authenticatedContext('admin-a').firestore()
    await assertSucceeds(setDoc(doc(adminDb, 'bookings', 'pd_admin_x'), booking({ cancelledReason: 'x' })))
  })

  test('owners cannot change planType', async () => {
    await seed('bookings', 'relabel', booking({ status: 'approved' }))
    await assertFails(updateDoc(doc(memberDb(), 'bookings', 'relabel'), { planType: 'fixed-desk' }))
    await assertFails(updateDoc(doc(memberDb(), 'bookings', 'relabel'), { planType: 'partner-desk' }))
  })

  // Owners may only cancel: any other field, named or not, is fixed.
  for (const [field, value] of [['planPeriod', 'monthly'], ['notes', 'x'], ['status', 'approved']]) {
    test(`owners cannot write ${field}`, async () => {
      await seed('bookings', `own-${field}`, booking({ status: 'pending', planType: 'fixed-desk', planGroupId: 'g2', planPeriod: 'weekly' }))
      await assertFails(updateDoc(doc(memberDb(), 'bookings', `own-${field}`), { [field]: value }))
    })
  }
}
