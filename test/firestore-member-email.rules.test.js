import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing'
import { deleteField, doc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore'

const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST)
const projectId = process.env.GCLOUD_PROJECT || 'danang-hub-member-email-rules'
let testEnv

const seed = async (id, data) => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'members', id), data)
  })
}

if (!hasEmulator) {
  test.skip('Firestore rules tests require FIRESTORE_EMULATOR_HOST')
} else {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId,
      firestore: { rules: await readFile('firestore.rules', 'utf8') }
    })
    await seed('admin-a', { membershipType: 'admin' })
    await seed('google-a', { membershipType: 'member', email: 'a@hub.dev' })
    await seed('legacy-a', { membershipType: 'member', email: 'typed@other.dev' })
    await seed('legacy-b', { membershipType: 'member', email: 'typed@other.dev' })
    await seed('wallet-a', { membershipType: 'member', email: '' })
  })

  after(async () => testEnv.cleanup())

  // Auth email in the ID token, as Firebase sets it; a wallet token has none.
  const memberDb = (uid, email) =>
    testEnv.authenticatedContext(uid, email ? { email, email_verified: true } : {}).firestore()
  const member = (uid, email) => doc(memberDb(uid, email), 'members', uid)

  test('owners can set the profile email to their Auth email', async () => {
    await assertSucceeds(updateDoc(member('legacy-a', 'real@hub.dev'), { email: 'real@hub.dev' }))
  })

  test('owners cannot set the profile email to another address', async () => {
    await assertFails(updateDoc(member('google-a', 'a@hub.dev'), { email: 'victim@hub.dev' }))
  })

  test('a wallet account without an Auth email types its own contact email', async () => {
    await assertSucceeds(updateDoc(member('wallet-a'), { email: 'me@wallet.dev' }))
    await assertSucceeds(updateDoc(member('wallet-a'), { email: '' }))
  })

  test('writes that leave the email alone still work, even a legacy mismatch', async () => {
    await assertSucceeds(updateDoc(member('google-a', 'a@hub.dev'), { bio: 'hi' }))
    await assertSucceeds(updateDoc(member('wallet-a'), { bio: 'hi' }))
    await assertSucceeds(updateDoc(member('legacy-b', 'real@hub.dev'), { bio: 'hi' }))
  })

  test('owners create with their Auth email, or none; a wallet account with any', async () => {
    const create = (uid, email, data) =>
      setDoc(member(uid, email), { membershipType: 'member', ...data })
    await assertSucceeds(create('new-google', 'g@hub.dev', { email: 'g@hub.dev' }))
    await assertSucceeds(create('new-wallet', null, { email: '' }))
    await assertSucceeds(create('new-wallet-typed', null, { email: 'me@wallet.dev' }))
    await assertFails(create('new-liar', 'l@hub.dev', { email: 'victim@hub.dev' }))
  })

  test('owners cannot remove a synced email', async () => {
    await assertFails(updateDoc(member('google-a', 'a@hub.dev'), { email: deleteField() }))
  })

  test('admins can still edit other members', async () => {
    const adminDb = memberDb('admin-a', 'admin@hub.dev')
    await assertSucceeds(updateDoc(doc(adminDb, 'members', 'google-a'), { displayName: 'A' }))
  })

  test('verified owners may bind proof only to their own Auth and profile address', async () => {
    await assertSucceeds(updateDoc(member('google-a', 'a@hub.dev'), { verifiedEmail: 'a@hub.dev' }))
    await assertFails(updateDoc(member('google-a', 'a@hub.dev'), { verifiedEmail: 'victim@hub.dev' }))
    await assertFails(updateDoc(member('legacy-b', 'real@hub.dev'), { verifiedEmail: 'real@hub.dev' }))
    await assertSucceeds(updateDoc(member('legacy-b', 'real@hub.dev'), { email: 'real@hub.dev', verifiedEmail: 'real@hub.dev' }))
  })

  test('unverified owners and wallet accounts cannot forge proof on create or update', async () => {
    const unverified = testEnv.authenticatedContext('unverified', { email: 'u@hub.dev', email_verified: false }).firestore()
    await assertFails(setDoc(doc(unverified, 'members', 'unverified'), {
      membershipType: 'member', email: 'u@hub.dev', verifiedEmail: 'u@hub.dev'
    }))
    await assertSucceeds(setDoc(doc(unverified, 'members', 'unverified'), {
      membershipType: 'member', email: 'u@hub.dev', verifiedEmail: ''
    }))
    await assertFails(updateDoc(doc(unverified, 'members', 'unverified'), { verifiedEmail: 'u@hub.dev' }))
    await assertFails(updateDoc(member('wallet-a'), { email: 'typed@hub.dev', verifiedEmail: 'typed@hub.dev' }))
    await assertFails(setDoc(member('new-wallet-liar'), {
      membershipType: 'member', email: 'typed@hub.dev', verifiedEmail: 'typed@hub.dev'
    }))
    await assertSucceeds(setDoc(member('new-verified', 'verified@hub.dev'), {
      membershipType: 'member', email: 'verified@hub.dev', verifiedEmail: 'verified@hub.dev'
    }))
  })

  test('admin edits cannot forge another member verification', async () => {
    const target = doc(memberDb('admin-a', 'admin@hub.dev'), 'members', 'google-a')
    await assertFails(updateDoc(target, { email: 'victim@hub.dev', verifiedEmail: 'victim@hub.dev' }))
    await assertFails(updateDoc(target, { email: 'admin@hub.dev', verifiedEmail: 'admin@hub.dev' }))
    await assertSucceeds(updateDoc(target, { displayName: 'Safe edit' }))
    await assertSucceeds(updateDoc(target, { verifiedEmail: '' }))
  })

  test('owners can clear proof and edit unrelated fields without fresh verification', async () => {
    await seed('old-proof', { membershipType: 'member', email: 'old@hub.dev', verifiedEmail: 'old@hub.dev' })
    const owner = doc(testEnv.authenticatedContext('old-proof', {
      email: 'old@hub.dev', email_verified: false
    }).firestore(), 'members', 'old-proof')
    await assertSucceeds(updateDoc(owner, { bio: 'still editable' }))
    await assertSucceeds(updateDoc(owner, { verifiedEmail: '' }))
    await assertFails(updateDoc(owner, { verifiedEmail: 'old@hub.dev' }))
  })

  test('verifiedEmailAt can be set only with fresh owner proof (#339)', async () => {
    const at = serverTimestamp()
    await seed('legacy-proof', { membershipType: 'member', email: 'l@hub.dev', verifiedEmail: 'l@hub.dev' })
    const unverifiedOwner = doc(testEnv.authenticatedContext('legacy-proof', {
      email: 'l@hub.dev', email_verified: false
    }).firestore(), 'members', 'legacy-proof')
    await assertFails(updateDoc(unverifiedOwner, { verifiedEmailAt: at }))
    await assertFails(updateDoc(unverifiedOwner, { verifiedEmailAt: Timestamp.now() }))
    await assertFails(updateDoc(doc(memberDb('admin-a', 'admin@hub.dev'), 'members', 'legacy-proof'), { verifiedEmailAt: at }))
    await assertFails(updateDoc(member('legacy-proof', 'other@hub.dev'), { verifiedEmailAt: at }))
    await assertFails(updateDoc(member('legacy-proof', 'l@hub.dev'), { verifiedEmailAt: Timestamp.now() }))
    await assertSucceeds(updateDoc(member('legacy-proof', 'l@hub.dev'), { verifiedEmailAt: at }))
  })

  test('new proof may carry the marker on create and update', async () => {
    await assertSucceeds(setDoc(member('new-marked', 'm@hub.dev'), {
      membershipType: 'member', email: 'm@hub.dev', verifiedEmail: 'm@hub.dev', verifiedEmailAt: serverTimestamp()
    }))
    await assertFails(setDoc(member('new-marked-liar', 'n@hub.dev'), {
      membershipType: 'member', email: 'n@hub.dev', verifiedEmail: '', verifiedEmailAt: serverTimestamp()
    }))
    await assertSucceeds(setDoc(member('new-unmarked', 'u2@hub.dev'), {
      membershipType: 'member', email: 'u2@hub.dev', verifiedEmail: '', verifiedEmailAt: null
    }))
    await assertSucceeds(updateDoc(member('google-a', 'a@hub.dev'), {
      verifiedEmail: 'a@hub.dev', verifiedEmailAt: serverTimestamp()
    }))
  })

  test('writers keep or clear the marker without fresh proof', async () => {
    await seed('marked', {
      membershipType: 'member', email: 'k@hub.dev', verifiedEmail: 'k@hub.dev', verifiedEmailAt: Timestamp.now()
    })
    const owner = doc(testEnv.authenticatedContext('marked', {
      email: 'k@hub.dev', email_verified: false
    }).firestore(), 'members', 'marked')
    await assertSucceeds(updateDoc(owner, { bio: 'kept' }))
    await assertFails(updateDoc(owner, { verifiedEmailAt: Timestamp.now() }))
    const admin = doc(memberDb('admin-a', 'admin@hub.dev'), 'members', 'marked')
    await assertSucceeds(updateDoc(admin, { displayName: 'K' }))
    await assertSucceeds(updateDoc(admin, { verifiedEmail: '', verifiedEmailAt: null }))
    await assertSucceeds(updateDoc(owner, { verifiedEmailAt: deleteField() }))
  })

}
