import test from 'node:test'
import assert from 'node:assert/strict'
import { DELETED_MEMBER_ID, bookingMemberName } from '../src/utils/deletedMember.js'

const members = [{ id: 'a', displayName: 'An' }, { id: 'b', email: 'b@example.com' }]

test('an anonymized booking shows the deleted-account label', () => {
  assert.equal(bookingMemberName(members, DELETED_MEMBER_ID, 'Deleted account'), 'Deleted account')
})

test('other bookings show the display name, then email, then the raw id', () => {
  assert.equal(bookingMemberName(members, 'a', 'Deleted account'), 'An')
  assert.equal(bookingMemberName(members, 'b', 'Deleted account'), 'b@example.com')
  assert.equal(bookingMemberName(members, 'gone', 'Deleted account'), 'gone')
})
