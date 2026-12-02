// Event Hall rules for events. Kept free of Firebase imports so the rules can be
// unit-tested. Extensions are required: tests load this through Node's ESM.
import { getHubDayOfWeek, parseHubDateTime, toDatetimeLocalHub } from './timezone.js'
import { rangeOverlapsClosure } from './hubClosures.js'

// Event spaces: after 6 PM on weekdays, 9 AM–10 PM on weekends
export const EVENT_SPACE_AVAILABILITY = {
  isAvailable: true,
  startHour: 9,          // Weekend start: 9 AM
  weekdayStartHour: 18,  // Weekday start: 6 PM (after office hours)
  endHour: 22,           // All days end: 10 PM
  availableDays: [0, 1, 2, 3, 4, 5, 6],
  slotDuration: 60,
  timezone: 'Asia/Ho_Chi_Minh'
}

// Fractional hour-of-day on the hub clock, e.g. 18:30 -> 18.5
const getHubHourOfDay = (date) => {
  const timePart = toDatetimeLocalHub(date).split('T')[1] || '00:00'
  const [hours, minutes] = timePart.split(':').map(Number)
  return hours + minutes / 60
}

const asHour = (value, fallback) => (typeof value === 'number' ? value : fallback)

// A venue's own settings can only narrow the policy window, never widen it.
// The admin form stores one `startHour`, which applies to weekends; weekdays
// keep the after-office-hours start.
const getVenueWindow = (amenity, isWeekend) => {
  const policyStart = isWeekend ? EVENT_SPACE_AVAILABILITY.startHour : EVENT_SPACE_AVAILABILITY.weekdayStartHour
  const venueStart = isWeekend ? amenity?.startHour : amenity?.weekdayStartHour
  return {
    start: Math.max(policyStart, asHour(venueStart, policyStart)),
    end: Math.min(EVENT_SPACE_AVAILABILITY.endHour, asHour(amenity?.endHour, EVENT_SPACE_AVAILABILITY.endHour))
  }
}

const getVenueDayError = (amenity, dayOfWeek) => {
  if (amenity?.isAvailable === false) return { key: 'memberEvents.modal.venueUnavailableError' }
  const availableDays = Array.isArray(amenity?.availableDays) ? amenity.availableDays : EVENT_SPACE_AVAILABILITY.availableDays
  return availableDays.includes(dayOfWeek) ? null : { key: 'memberEvents.modal.venueDayError' }
}

const parseEventStart = (dateValue) => {
  if (!dateValue) return null
  const date = parseHubDateTime(dateValue)
  return Number.isNaN(date.getTime()) ? null : date
}

// `{ key }` for a rule no event may break (a Hub closure, an unavailable venue,
// the venue's closed day), or null. `amenity` is the selected venue; without
// one only the Hub-wide policy applies.
export const getEventSpaceError = (dateValue, durationMinutes = 60, amenity = null) => {
  const date = parseEventStart(dateValue)
  if (!date) return null
  const end = new Date(date.getTime() + durationMinutes * 60 * 1000)
  // A Hub closure outranks the venue rules: no start time on that day is valid.
  if (rangeOverlapsClosure(date, end)) return { key: 'memberEvents.modal.hubClosedError' }
  return getVenueDayError(amenity, getHubDayOfWeek(date))
}

// `{ key, params }` when the event starts or ends outside the venue's usual
// hours that day, else null. Only a warning: events don't book the hall, and
// the Hub team agrees the time with the organizer when reviewing.
export const getEventSpaceHoursWarning = (dateValue, durationMinutes = 60, amenity = null) => {
  const date = parseEventStart(dateValue)
  if (!date) return null
  const dayOfWeek = getHubDayOfWeek(date)
  const window = getVenueWindow(amenity, dayOfWeek === 0 || dayOfWeek === 6)
  // e.g. a venue closing at 17:00 on a weekday, when events start from 18:00.
  if (window.end <= window.start) return { key: 'memberEvents.modal.noHoursWarning' }
  const startHour = getHubHourOfDay(date)
  if (startHour >= window.start && startHour + durationMinutes / 60 <= window.end) return null
  return { key: 'memberEvents.modal.hoursWarning', params: { start: window.start, end: window.end } }
}
