export const isEventRegistered = (event, uid) => {
  return event.attendees?.includes(uid) || false
}

export const isOnEventWaitlist = (event, uid) => {
  return event.waitlist?.includes(uid) || false
}

export const getEventWaitlistPosition = (event, uid) => {
  if (!event.waitlist || !isOnEventWaitlist(event, uid)) return null
  return event.waitlist.indexOf(uid) + 1
}

// Filter upcoming events by date (approved and pending)
export const filterUpcomingEvents = (events) => events.filter(e => {
  if (!e.date) return false
  const eventDate = e.date instanceof Date ? e.date : new Date(e.date)
  const now = new Date()
  return eventDate > now
})

// Past events (only approved ones for historical record)
export const filterPastEvents = (events) => events.filter(e => {
  if (!e.date) return false
  const eventDate = e.date instanceof Date ? e.date : new Date(e.date)
  const now = new Date()
  return eventDate <= now
})

export const isFutureEvent = (event) => new Date(event.date) > new Date()
