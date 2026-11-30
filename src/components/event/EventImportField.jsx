import { useState } from 'react'
import { importEventFromUrl } from '../../services/functions'
import { fetchBannerFile } from '../../services/storage'
import { showToast } from '../../utils/toast'
import { getImportedFormValues } from './eventFields'
import { getEventImportErrorKey } from '../../utils/eventImportErrors'

// Most of the event form is uncontrolled (inputs keep their own values), so an
// import writes straight to those inputs. Start and duration are controlled:
// they go through changeEventTime in one call, which also re-runs the Event
// Hall check. Empty draft values are skipped, so an import never clears what
// the user already typed.
const fillEventForm = (form, values, changeEventTime) => {
  for (const name of ['title', 'description', 'eventLink']) {
    if (values[name]) form.elements[name].value = values[name]
  }
  const changes = {}
  if (values.date) changes.start = values.date
  if (values.duration) changes.duration = values.duration
  changeEventTime(changes, form)
}

// Puts the event's cover into the banner file input, as if it had been picked
// by hand, so it takes the normal upload path on submit. The change event
// lets the banner field show its preview. False when there is no usable cover.
const importBanner = async (form, imageUrl) => {
  if (!imageUrl) return false
  try {
    const transfer = new DataTransfer()
    transfer.items.add(await fetchBannerFile(imageUrl))
    form.elements.banner.files = transfer.files
    form.elements.banner.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  } catch (error) {
    console.error('Event cover import failed:', error)
    return false
  }
}

// Pre-fills the create form from a supported event link. It has no `name`, so the pasted
// link is never part of the submitted event.
const EventImportField = ({ changeEventTime, t }) => {
  const [url, setUrl] = useState('')
  const [isImporting, setIsImporting] = useState(false)

  const importEvent = async (form) => {
    if (!url.trim() || isImporting) return
    setIsImporting(true)
    try {
      const draft = await importEventFromUrl(url.trim())
      // Closing the modal removes the form. A late import must not touch it:
      // the start and duration live on the page and would carry into the next new event.
      if (!form.isConnected) return
      fillEventForm(form, getImportedFormValues(draft), changeEventTime)
      const hasBanner = await importBanner(form, draft.image)
      if (!form.isConnected) return
      if (hasBanner) showToast(t('toast.eventImported'), 'success')
      else showToast(t('toast.eventImportedNoBanner'), 'info', 5000)
    } catch (error) {
      showToast(t(getEventImportErrorKey(error)), 'error')
    } finally {
      setIsImporting(false)
    }
  }

  // Enter in this input would otherwise submit the whole event form.
  const importOnEnter = (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    importEvent(event.target.form)
  }

  return (
    <div className="form-group event-import">
      <label className="form-label" htmlFor="event-import-url">{t('memberEvents.modal.importLabel')}</label>
      <div className="event-import-row">
        <input id="event-import-url" type="text" inputMode="url" className="form-field" placeholder={t('memberEvents.modal.eventLinkPlaceholder')} value={url} onChange={(event) => setUrl(event.target.value)} onKeyDown={importOnEnter} />
        <button type="button" className="btn btn-secondary" onClick={(event) => importEvent(event.target.form)} disabled={isImporting || !url.trim()}>
          {t(isImporting ? 'memberEvents.modal.importing' : 'memberEvents.modal.importButton')}
        </button>
      </div>
      <small className="form-hint">{t('memberEvents.modal.importHint')}</small>
    </div>
  )
}

export default EventImportField
