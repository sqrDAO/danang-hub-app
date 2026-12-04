import test from 'node:test'
import assert from 'node:assert/strict'
import status from '../functions/bookingStatus.js'
import { makeStore } from './helpers/mcpStore.js'

test('a delayed desk approval or hours-limit decision preserves a member cancellation', async () => {
  const { db, data } = makeStore({ 'bookings/desk': { status: 'pending' } })
  const booking = db.collection('bookings').doc('desk')
  const cancelled = { status: 'cancelled', updatedAt: 'member-cancellation' }
  await db.runTransaction(async tx => tx.update(booking, cancelled))

  for (const decision of [{ status: 'approved' }, { status: 'cancelled', cancelledReason: 'monthly-hours-limit' }]) {
    await status.updatePendingBooking(db, booking, decision)
    assert.deepEqual(data.get('bookings/desk'), cancelled)
  }
})

test('a pending desk booking can still be auto-approved', async () => {
  const { db, data } = makeStore({ 'bookings/desk': { status: 'pending' } })
  await status.updatePendingBooking(db, db.collection('bookings').doc('desk'), { status: 'approved' })
  assert.equal(data.get('bookings/desk').status, 'approved')
})

test('a desk booking is approved only while it is pending and the desk has room', async () => {
  const { db, data } = makeStore({ 'bookings/free': { status: 'pending' }, 'bookings/full': { status: 'pending' }, 'bookings/gone': { status: 'cancelled' } })
  const ref = id => db.collection('bookings').doc(id)
  assert.equal(await status.approvePendingIfFree(db, ref('free'), async () => true), 'approved')
  assert.equal(data.get('bookings/free').status, 'approved')
  assert.equal(await status.approvePendingIfFree(db, ref('full'), async () => false), 'full')
  assert.equal(data.get('bookings/full').status, 'pending')
  let asked = false
  assert.equal(await status.approvePendingIfFree(db, ref('gone'), async () => { asked = true; return true }), 'skipped')
  assert.equal(await status.approvePendingIfFree(db, ref('missing'), async () => true), 'skipped')
  assert.deepEqual([asked, data.get('bookings/gone').status, data.has('bookings/missing')], [false, 'cancelled', false])
})

test('two bookings racing for the last seat are not both approved', async () => {
  const { db, data } = makeStore({ 'bookings/a': { status: 'pending' }, 'bookings/b': { status: 'pending' } })
  // One seat: free while no booking is approved. Read through the transaction.
  const oneSeat = async tx => (await tx.get(db.collection('bookings').where('status', '==', 'approved'))).size === 0
  const outcomes = await Promise.all(['a', 'b'].map(id => status.approvePendingIfFree(db, db.collection('bookings').doc(id), oneSeat)))
  assert.deepEqual(outcomes.toSorted(), ['approved', 'full'])
  assert.equal(['a', 'b'].filter(id => data.get(`bookings/${id}`).status === 'approved').length, 1)
})
