// Bookings of a deleted account keep this memberId (functions/accountDeletion.js).
export const DELETED_MEMBER_ID = 'deleted-member'

// Admin lists name a booking's member; an anonymized booking shows
// `deletedLabel` ("Deleted account") instead of the raw id.
export const bookingMemberName = (members, memberId, deletedLabel) => {
  if (memberId === DELETED_MEMBER_ID) return deletedLabel
  const member = members.find(m => m.id === memberId)
  return member?.displayName || member?.email || memberId
}
