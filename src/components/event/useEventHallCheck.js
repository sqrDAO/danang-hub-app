import { useState } from 'react'
import { validateEventSpaceTime } from '../../utils/eventSpaceHours'

// The "uses a Hub space" checkbox, the start and duration, and the Event Hall
// hours error, shared by the member and admin event forms so both re-check the
// same way.
export const useEventHallCheck = (t, amenities) => {
  const [linkAmenity, setLinkAmenity] = useState(false)
  // The start input's datetime-local value and the duration in minutes.
  const [eventStart, setEventStart] = useState('')
  const [eventDuration, setEventDuration] = useState(60)
  const [dateError, setDateError] = useState(null)

  // Reads the selected venue from the form. Values that just changed are
  // passed in explicitly, before the state update lands.
  const checkEventHall = (form, { linked = linkAmenity, start = eventStart, duration = eventDuration } = {}) => {
    const { amenityId } = form.elements
    const amenity = amenities.find(candidate => candidate.id === amenityId?.value)
    const error = linked ? validateEventSpaceTime(start, duration, amenity) : null
    setDateError(error ? t(error.key, error.params) : null)
    return !error
  }

  const setEventHallRequest = (linked, form) => {
    setLinkAmenity(linked)
    checkEventHall(form, { linked })
  }

  // Every start or duration change (the inputs and an import) comes through
  // here, so one call can set both and check them together.
  const changeEventTime = (changes, form) => {
    const next = { start: eventStart, duration: eventDuration, ...changes }
    setEventStart(next.start)
    setEventDuration(next.duration)
    checkEventHall(form, next)
  }

  const resetEventHallCheck = (linked = false, duration = 60, start = '') => {
    setLinkAmenity(linked)
    setEventStart(start)
    setEventDuration(duration)
    setDateError(null)
  }

  return {
    linkAmenity, eventStart, eventDuration, dateError,
    checkEventHall, setEventHallRequest, changeEventTime, resetEventHallCheck
  }
}
