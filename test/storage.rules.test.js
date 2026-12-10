import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing'
import { doc, setDoc } from 'firebase/firestore'
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage'

// storage.rules reads members/{uid} for the admin check, so the Firestore
// emulator runs too (npm run test:rules starts both).
const hasEmulator = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST)
const projectId = process.env.GCLOUD_PROJECT || 'danang-hub-storage-rules'
let testEnv

const MB = 1024 * 1024
const image = { contentType: 'image/png' }
const bytes = (size = 16) => new Uint8Array(size)
const storageAs = (uid) => (uid ? testEnv.authenticatedContext(uid) : testEnv.unauthenticatedContext()).storage()

const seedFile = async (path) => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await uploadBytes(ref(context.storage(), path), bytes(), image)
  })
}

if (!hasEmulator) {
  test.skip('Storage rules tests require the Storage and Firestore emulators')
} else {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId,
      storage: { rules: await readFile('storage.rules', 'utf8') },
      firestore: { rules: await readFile('firestore.rules', 'utf8') }
    })
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'members', 'admin-a'), { membershipType: 'admin' })
      await setDoc(doc(context.firestore(), 'members', 'member-a'), { membershipType: 'member' })
    })
  })

  after(async () => testEnv.cleanup())

  test('members upload an image as their own avatar', async () => {
    await assertSucceeds(uploadBytes(ref(storageAs('member-a'), 'members/member-a/avatar/a.png'), bytes(), image))
  })

  test('members cannot upload another member\'s avatar', async () => {
    await assertFails(uploadBytes(ref(storageAs('member-b'), 'members/member-a/avatar/b.png'), bytes(), image))
  })

  test('avatars must be images', async () => {
    await assertFails(uploadBytes(ref(storageAs('member-a'), 'members/member-a/avatar/a.txt'), bytes(), { contentType: 'text/plain' }))
  })

  test('avatars must be under 10 MB', async () => {
    await assertFails(uploadBytes(ref(storageAs('member-a'), 'members/member-a/avatar/big.png'), bytes(10 * MB), image))
  })

  test('anyone can read an avatar', async () => {
    await seedFile('members/member-a/avatar/read.png')
    await assertSucceeds(getBytes(ref(storageAs(null), 'members/member-a/avatar/read.png')))
  })

  test('only the owner deletes their avatar', async () => {
    await seedFile('members/member-a/avatar/del.png')
    await assertFails(deleteObject(ref(storageAs('member-b'), 'members/member-a/avatar/del.png')))
    await assertSucceeds(deleteObject(ref(storageAs('member-a'), 'members/member-a/avatar/del.png')))
  })

  test('admins upload amenity photos', async () => {
    await assertSucceeds(uploadBytes(ref(storageAs('admin-a'), 'amenities/desk-1/a.png'), bytes(), image))
  })

  test('members cannot upload amenity photos', async () => {
    await assertFails(uploadBytes(ref(storageAs('member-a'), 'amenities/desk-1/b.png'), bytes(), image))
  })

  test('amenity photos must be under 5 MB', async () => {
    await assertFails(uploadBytes(ref(storageAs('admin-a'), 'amenities/desk-1/big.png'), bytes(5 * MB), image))
  })

  test('signed-in members upload event banners', async () => {
    await assertSucceeds(uploadBytes(ref(storageAs('member-a'), 'events/banners/a.png'), bytes(), image))
  })

  test('signed-out visitors cannot upload event banners', async () => {
    await assertFails(uploadBytes(ref(storageAs(null), 'events/banners/b.png'), bytes(), image))
  })

  test('only admins delete event banners', async () => {
    await seedFile('events/banners/del.png')
    await assertFails(deleteObject(ref(storageAs('member-a'), 'events/banners/del.png')))
    await assertSucceeds(deleteObject(ref(storageAs('admin-a'), 'events/banners/del.png')))
  })

  test('other paths are closed, even to admins', async () => {
    await assertFails(uploadBytes(ref(storageAs('admin-a'), 'other/a.png'), bytes(), image))
  })
}
