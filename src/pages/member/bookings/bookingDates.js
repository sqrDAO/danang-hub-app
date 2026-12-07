import { formatDateDDMMYYYY, toDateInputHub, HUB_TIMEZONE } from '../../../utils/timezone'

// Member's own bookings: 90 days back (past activity) + 365 days forward
// (recurring/fixed-desk plans can extend up to a year out). Deliberately
// browser-local: this is only a generously padded fetch window, never a booking
// time, so a few hours of drift at either edge changes nothing.
export const getMemberBookingsWindow = () => {
  const start = new Date()
  start.setDate(start.getDate() - 90)
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setDate(end.getDate() + 365)
  end.setHours(23, 59, 59, 999)
  return { startDate: start, endDate: end }
}

export const formatBookingDuration = (startTime, endTime, t) => {
  if (!startTime || !endTime) return t('common.na')
  const minutes = (new Date(endTime) - new Date(startTime)) / (1000 * 60)
  return minutes >= 60
    ? t('memberBookings.modal.durationHours', { count: minutes / 60 })
    : t('memberBookings.modal.durationMinutes', { count: minutes })
}

export const formatDateTimeForDisplay = (value, locale, t) => {
  if (!value) return t('common.na')
  const d = value instanceof Date ? value : new Date(value)
  const datePart = formatDateDDMMYYYY(d)
  // Both halves must be the hub's. formatDateDDMMYYYY pins the timezone, so a
  // browser-local time here would pair a hub date with a local clock time and
  // render a combination that never existed.
  const timePart = d.toLocaleTimeString(locale, {
    timeZone: HUB_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${datePart} ${timePart}`
}

export const getTodayString = () => {
  return toDateInputHub(new Date())
}

export const getMinRecurringEndDate = (selectedDate) => {
  const base = selectedDate instanceof Date ? selectedDate : new Date()
  // Shift a month on the hub calendar. Browser-local setMonth/setHours would
  // land a day early for anyone east of +07:00. `month` is 1-based here, so
  // passing it as the 0-based argument is the +1 month, and Date.UTC folds the
  // December and end-of-month overflow the same way setMonth does.
  const [year, month, day] = toDateInputHub(base).split('-').map(Number)
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
}
