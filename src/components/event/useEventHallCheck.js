import { useRef, useState } from 'react'
import { validateEventSpaceTime } from '../../utils/eventSpaceHours'
import { getEndTimeValue, readEventTime } from './eventFields'

// editOwnEvent (functions/eventLifecycle.js) rejects anything shorter, so a
// shorter event could be created but never edited by its organizer.
const MIN_EVENT_MINUTES = 15

const getTimeError = ({ start, duration }, linked, amenity) => {
  if (duration !== null && duration <= 0) return { key: 'memberEvents.modal.endBeforeStartError' }
  if (duration !== null && duration < MIN_EVENT_MINUTES) {
    return { key: 'memberEvents.modal.minDurationError', params: { minutes: MIN_EVENT_MINUTES } }
  }
  return linked ? validateEventSpaceTime(start, duration ?? 60, amenity) : null
}

// The "uses a Hub space" checkbox, the event's time row, and the time errors,
// shared by the member and admin event forms so both re-check the same way.
export const useEventHallCheck = (t, amenities) => {
  const [linkAmenity, setLinkAmenity] = useState(false)
  // The last valid start-to-end gap in minutes, so moving the start moves the end.
  const durationRef = useRef(60)
  const [dateError, setDateError] = useState(null)

  // Reads the times and selected venue from the form. `linked` is passed
  // explicitly on change, before the state update lands.
  const checkEventHall = (form, { linked = linkAmenity } = {}) => {
    const amenity = amenities.find(candidate => candidate.id === form.elements.amenityId?.value)
    const error = getTimeError(readEventTime(new FormData(form)), linked, amenity)
    setDateError(error ? t(error.key, error.params) : null)
    return !error
  }

  const setEventHallRequest = (linked, form) => {
    setLinkAmenity(linked)
    checkEventHall(form, { linked })
  }

  // A new start drags the end along; a new end sets a new gap.
  const changeEventTime = (input) => {
    const form = input.form
    if (input.name === 'startTime' && input.value) {
      form.elements.endTime.value = getEndTimeValue(input.value, durationRef.current)
    }
    const { duration } = readEventTime(new FormData(form))
    if (duration > 0) durationRef.current = duration
    checkEventHall(form)
  }

  // An import's hub-time start ("2026-12-01T18:30") and, if the page had one, its length.
  const fillEventTime = (form, start, duration) => {
    if (duration) durationRef.current = duration
    if (start) [form.elements.date.value, form.elements.startTime.value] = start.split('T')
    changeEventTime(form.elements.startTime)
  }

  const resetEventHallCheck = (linked = false, duration = 60) => {
    setLinkAmenity(linked)
    durationRef.current = duration
    setDateError(null)
  }

  return {
    linkAmenity, dateError,
    checkEventHall, setEventHallRequest, changeEventTime, fillEventTime, resetEventHallCheck
  }
}
