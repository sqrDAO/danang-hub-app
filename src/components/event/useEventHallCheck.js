import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { appLocale } from '../../utils/appLocale'
import { formatHour, getEndTimeValue, getEventTimeIssues, readEventTime } from './eventFields'

const NO_ISSUES = { error: null, warning: null }

// The "no usual hours" warning has no window to show.
const translateWarning = (warning, t, locale) => t(warning.key, warning.params && {
  start: formatHour(warning.params.start, locale),
  end: formatHour(warning.params.end, locale)
})

// The "uses a Hub space" checkbox, the event's time row, the time errors (block
// submit) and the Event Hall hours warning (doesn't), shared by the member and
// admin event forms so both re-check the same way.
export const useEventHallCheck = (t, amenities) => {
  const { i18n } = useTranslation()
  const [linkAmenity, setLinkAmenity] = useState(false)
  // The last valid start-to-end gap in minutes, so moving the start moves the end.
  const durationRef = useRef(60)
  // Kept as keys and translated below, so the text follows a language switch.
  const [issues, setIssues] = useState(NO_ISSUES)

  // Reads the times and selected venue from the form. A new function only when
  // the Hub space toggle or the venues change, which EventFormModal re-checks on;
  // so `amenities` must keep its identity between renders.
  const checkEventHall = useCallback((form) => {
    const amenity = amenities.find(candidate => candidate.id === form.elements.amenityId?.value)
    const next = getEventTimeIssues(readEventTime(new FormData(form)), linkAmenity, amenity)
    setIssues(next)
    return !next.error
  }, [amenities, linkAmenity])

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
    setIssues(NO_ISSUES)
  }

  return {
    linkAmenity,
    dateError: issues.error ? t(issues.error.key, issues.error.params) : null,
    dateWarning: issues.warning ? translateWarning(issues.warning, t, appLocale(i18n.language)) : null,
    // Ticking re-checks from EventFormModal, once the venue select is in the form.
    setEventHallRequest: setLinkAmenity,
    checkEventHall, changeEventTime, fillEventTime, resetEventHallCheck
  }
}
