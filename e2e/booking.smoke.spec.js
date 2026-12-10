// The member booking happy path in a real browser: sign in with email, book
// a desk, see the auto-approval, cancel a pending booking. Data is seeded
// with the admin SDK on the emulators (npm run test:e2e).
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'

// firebase-admin is a Functions dependency, not an app one.
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore, Timestamp } = require('firebase-admin/firestore')

const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-danang' })
const db = getFirestore(app)

const MEMBER = { uid: 'e2e-member', email: 'e2e-member@test.local', password: 'password123' }
const DAY_MS = 24 * 60 * 60 * 1000

test.beforeAll(async () => {
  await getAuth(app).createUser({ ...MEMBER, emailVerified: true })
  // A complete profile, so sign-in lands on the app, not the profile form.
  await db.collection('members').doc(MEMBER.uid).set({
    email: MEMBER.email, displayName: 'E2E Member', company: 'Test Co', jobTitle: 'Tester',
    membershipType: 'member', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  })
  // Open every day, 06:00-22:00, so the test passes whatever day CI runs.
  const everyDay = { startHour: 6, endHour: 22, availableDays: [0, 1, 2, 3, 4, 5, 6] }
  await db.collection('amenities').doc('e2e-desk').set({ name: 'E2E Desk', type: 'desk', capacity: 1, ...everyDay })
  await db.collection('amenities').doc('e2e-room').set({ name: 'E2E Room', type: 'meeting-room', capacity: 4, ...everyDay })
  // Meeting rooms are never auto-approved, so this one stays pending for the
  // cancel step. Members can cancel only pending bookings.
  const start = new Date(Math.ceil((Date.now() + 10 * DAY_MS) / DAY_MS) * DAY_MS + 3 * 60 * 60 * 1000)
  await db.collection('bookings').doc('e2e-pending').set({
    memberId: MEMBER.uid, amenityId: 'e2e-room', status: 'pending',
    startTime: Timestamp.fromDate(start), endTime: Timestamp.fromMillis(start.getTime() + 60 * 60 * 1000),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  })
})

test.afterAll(() => db.terminate())

const card = (page, name) => page.locator('.booking-tile').filter({ hasText: name })

test('a member books a desk, sees it approved, and cancels a pending booking', async ({ page }) => {
  await page.goto('/login')
  await page.locator('input[name="email"]').fill(MEMBER.email)
  await page.locator('input[name="password"]').fill(MEMBER.password)
  await page.locator('button.email-submit-button').click()
  await page.waitForURL(/\/member/)

  await page.goto('/member/bookings')
  await page.locator('.amenity-card').filter({ hasText: 'E2E Desk' })
    .getByRole('button', { name: 'Book Now' }).click()
  // Next week, so the booking is never today (a today booking shows the
  // entry pass instead of its status).
  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('button.time-slot.available:not([disabled])').first().click()
  await page.getByRole('button', { name: 'Continue to Confirm' }).click()
  await page.getByRole('button', { name: 'Confirm Booking' }).click()

  // autoApproveDeskBooking approves it on the server.
  await expect(card(page, 'E2E Desk').getByText('Approved')).toBeVisible({ timeout: 20000 })

  page.once('dialog', (dialog) => dialog.accept())
  const pending = card(page, 'E2E Room')
  await expect(pending.getByText('Pending')).toBeVisible()
  await pending.getByRole('button', { name: 'Cancel' }).click()
  await expect(card(page, 'E2E Room').getByText('Cancelled')).toBeVisible()
})
