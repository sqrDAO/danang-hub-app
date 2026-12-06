import { formatDateDDMMYYYY } from './timezone.js'
import { memberCreatedAtDate } from './memberSort.js'

const DAY_MS = 1000 * 60 * 60 * 24

// Relative "member for" text from an already-parsed Date.
export const formatMemberSince = (date, t, now = new Date()) => {
  const months = Math.floor((now - date) / (DAY_MS * 30))
  if (months < 1) return t('profile.memberSinceRelative.lessThanMonth')
  if (months === 1) return t('profile.memberSinceRelative.oneMonth')
  if (months < 12) return t('profile.memberSinceRelative.months', { count: months })
  const years = Math.floor(months / 12)
  return years === 1 ? t('profile.memberSinceRelative.oneYear') : t('profile.memberSinceRelative.years', { count: years })
}

// "dd/mm/yyyy (N months)" in hub time, read the way the member sort reads
// createdAt (offset-free strings as UTC, Timestamps exactly), or common.na.
export const formatMemberSinceDetail = (createdAt, t, now = new Date()) => {
  const date = memberCreatedAtDate(createdAt)
  return date ? `${formatDateDDMMYYYY(date)} (${formatMemberSince(date, t, now)})` : t('common.na')
}
