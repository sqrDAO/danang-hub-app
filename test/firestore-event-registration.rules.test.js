import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing'
import { arrayRemove, arrayUnion, doc, setDoc, updateDoc } from 'firebase/firestore'

// Members change `attendees`/`waitlist` only through the
// updateEventRegistration callable (Admin SDK). These tests pin the rules side:
// no member, organizer included, can write either field directly.

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST)
const projectId = process.env.GCLOUD_PROJECT || 'danang-hub-event-registration-rules'
let testEnv

const event = (overrides = {}) => ({
  organizerId: 'organizer-a',
  status: 'approved',
  title: 'Future event',
  date: '2030-01-01T10:00:00.000Z',
  capacity: 2,
  attendees: ['member-c'],
  waitlist: ['member-d'],
  revision: 1,
  ...overrides
})

const seed = async (path, id, data) => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path, id), data)
  })
}

const eventRefFor = (uid, eventId) =>
  doc(testEnv.authenticatedContext(uid).firestore(), 'events', eventId)

if (!hasEmulator) {
  test.skip('Firestore rules tests require FIRESTORE_EMULATOR_HOST')
} else {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId,
      firestore: { rules: await readFile('firestore.rules', 'utf8') }
    })
    await seed('members', 'admin-a', { membershipType: 'admin' })
    await seed('members', 'member-b', { membershipType: 'member' })
  })

  after(async () => testEnv.cleanup())

  test('a member cannot add their own uid to attendees or waitlist', async () => {
    await seed('events', 'own-uid', event())
    const ref = eventRefFor('member-b', 'own-uid')

    await assertFails(updateDoc(ref, { attendees: arrayUnion('member-b') }))
    await assertFails(updateDoc(ref, { waitlist: arrayUnion('member-b') }))
  })

  test('a member cannot remove themselves by a direct write', async () => {
    await seed('events', 'self-remove', event())

    await assertFails(updateDoc(
      eventRefFor('member-c', 'self-remove'), { attendees: arrayRemove('member-c') }
    ))
    await assertFails(updateDoc(
      eventRefFor('member-d', 'self-remove'), { waitlist: arrayRemove('member-d') }
    ))
  })

  test('a member cannot replace, clear or retype the lists', async () => {
    await seed('events', 'replace', event())
    const ref = eventRefFor('member-b', 'replace')

    await assertFails(updateDoc(ref, { attendees: [] }))
    await assertFails(updateDoc(ref, { waitlist: [] }))
    await assertFails(updateDoc(ref, { attendees: ['member-b', 'member-d'], waitlist: [] }))
    await assertFails(updateDoc(ref, { attendees: 'member-b' }))
  })

  test('the organizer cannot write the lists either', async () => {
    await seed('events', 'organizer', event())
    const ref = eventRefFor('organizer-a', 'organizer')

    await assertFails(updateDoc(ref, { attendees: [] }))
    await assertFails(updateDoc(ref, { waitlist: arrayUnion('organizer-a') }))
  })

  test('a signed-out visitor cannot write the lists', async () => {
    await seed('events', 'anonymous', event())
    const ref = doc(testEnv.unauthenticatedContext().firestore(), 'events', 'anonymous')

    await assertFails(updateDoc(ref, { attendees: arrayUnion('visitor') }))
  })

  test('an admin can still write attendees and waitlist', async () => {
    await seed('events', 'admin', event())
    const ref = eventRefFor('admin-a', 'admin')

    await assertSucceeds(updateDoc(ref, { attendees: arrayUnion('member-d'), waitlist: [] }))
    await assertSucceeds(updateDoc(ref, { attendees: arrayRemove('member-c') }))
  })
}
