import { useState, useEffect, useRef } from 'react'
import Modal from '../Modal'
import EventImportField from './EventImportField'
import { toDatetimeLocalHub } from '../../utils/timezone'
import { MAX_EVENT_CAPACITY, getEventVenueId, getEventSpaces, getDefaultEventSpace, getAmenityName, getEndTimeValue } from './eventFields'
import './EventFormModal.css'

const EventGuidelinesAcknowledgement = ({ hasAcceptedGuidelines, setHasAcceptedGuidelines, t }) => (
  <div className="form-group event-guidelines-ack">
    <label className="form-checkbox">
      <input type="checkbox" checked={hasAcceptedGuidelines} onChange={(event) => setHasAcceptedGuidelines(event.target.checked)} />
      <span>{t('memberEvents.modal.guidelinesPrefix')} <a href="https://www.danangblockchainhub.com/event-guidelines.html" target="_blank" rel="noopener noreferrer">{t('memberEvents.modal.guidelinesLink')}</a>.</span>
    </label>
    <small className="form-hint">{t('memberEvents.modal.guidelinesHint')}</small>
  </div>
)

// An edited event's date, start and end as the time row's input values. An older
// event of a day or more would wrap to an end that looks valid; capped at one
// day, its end equals its start, so the form flags it on open.
const getTimeDefaults = (event) => {
  if (!event?.date) return { date: '', startTime: '', endTime: '' }
  const [date, startTime] = toDatetimeLocalHub(event.date).split('T')
  return { date, startTime, endTime: getEndTimeValue(startTime, Math.min(event.duration || 60, 24 * 60)) }
}

const getEventFormDefaults = (event) => ({
  title: event?.title ?? '',
  description: event?.description ?? '',
  time: getTimeDefaults(event),
  capacity: String(event?.capacity ?? MAX_EVENT_CAPACITY),
  hostingProjects: event?.hostingProjects ?? '',
  eventLink: event?.eventLink ?? ''
})

const EventTextFields = ({ defaults, t }) => <>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.titleLabel')}</label>
      <input type="text" name="title" className="form-field" placeholder={t('memberEvents.modal.titlePlaceholder')} defaultValue={defaults.title} required />
    </div>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.descriptionLabel')}</label>
      <textarea name="description" className="form-field" placeholder={t('memberEvents.modal.descriptionPlaceholder')} defaultValue={defaults.description} rows="3" required aria-required />
    </div>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.hostingProjectsLabel')}</label>
      <input type="text" name="hostingProjects" className="form-field" placeholder={t('memberEvents.modal.hostingProjectsPlaceholder')} defaultValue={defaults.hostingProjects} />
    </div>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.eventLinkLabel')}</label>
      <input type="url" name="eventLink" className="form-field" placeholder={t('memberEvents.modal.eventLinkPlaceholder')} defaultValue={defaults.eventLink} />
    </div>
  </>

const EventBannerField = ({ bannerInputRef, isEdit, currentBannerUrl, t }) => {
  // Preview of the chosen file, whether picked by hand or placed by an import.
  const [chosenBannerUrl, setChosenBannerUrl] = useState(null)
  useEffect(() => () => {
    if (chosenBannerUrl) URL.revokeObjectURL(chosenBannerUrl)
  }, [chosenBannerUrl])
  const previewChosenBanner = (event) => {
    const file = event.target.files?.[0]
    setChosenBannerUrl(file ? URL.createObjectURL(file) : null)
  }
  const previewUrl = chosenBannerUrl || currentBannerUrl
  const bannerLabelKey = isEdit
    ? 'memberEvents.modal.bannerUploadReplaceLabel'
    : 'memberEvents.modal.bannerUploadLabel'
  return <div className="form-group">
    <label className="form-label">{t('memberEvents.modal.bannerLabel')}</label>
    <div className="event-banner-upload">
      <input ref={bannerInputRef} type="file" name="banner" id="event-banner-input" className="event-banner-input" accept="image/jpeg,image/jpg,image/png,image/webp" required={!isEdit} aria-required={!isEdit} onChange={previewChosenBanner} />
      <span className="event-banner-upload-label">{t(bannerLabelKey)}</span>
    </div>
    <small className="form-hint">{t('memberEvents.modal.bannerHint')}</small>
    {previewUrl && <img className="event-banner-preview" src={previewUrl} alt={t('memberEvents.modal.bannerLabel')} />}
  </div>
}

// One day only: a date, then start – end on that day.
const EventTimeRow = ({ time, dateError, changeEventTime, t }) => {
  const fieldClass = `form-field ${dateError ? 'form-field-error' : ''}`
  const onChange = (event) => changeEventTime(event.target)
  return <div className="event-time-row">
    <input type="date" id="event-date" name="date" className={`${fieldClass} event-time-date`} aria-label={t('memberEvents.modal.dateLabel')} defaultValue={time.date} onChange={onChange} required />
    <input type="time" name="startTime" className={fieldClass} aria-label={t('memberEvents.modal.startTimeLabel')} defaultValue={time.startTime} onChange={onChange} required />
    <span className="event-time-dash" aria-hidden="true">–</span>
    <input type="time" name="endTime" className={fieldClass} aria-label={t('memberEvents.modal.endTimeLabel')} defaultValue={time.endTime} onChange={onChange} required />
  </div>
}

const EventScheduleFields = ({ dateError, dateWarning, time, changeEventTime, linkAmenity, capacity, t }) => <>
    <div className="form-group">
      <label className="form-label" htmlFor="event-date">{t('memberEvents.modal.dateTimeLabel')}</label>
      <EventTimeRow time={time} dateError={dateError} changeEventTime={changeEventTime} t={t} />
      {linkAmenity && <small className="form-hint">{t('memberEvents.modal.availabilityHint')}</small>}
      {dateError && <p className="form-error">{dateError}</p>}
      {dateWarning && <p className="form-warning">{dateWarning}</p>}
    </div>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.capacityLabel')}</label>
      <input type="number" name="capacity" className="form-field" defaultValue={capacity} min="1" max={MAX_EVENT_CAPACITY} required />
      <small className="form-hint">{t('memberEvents.modal.capacityHint', { max: MAX_EVENT_CAPACITY })}</small>
    </div>
  </>

const EventDetailsFields = ({
  editingEvent, dateError, dateWarning, changeEventTime, bannerInputRef, linkAmenity, t
}) => {
  const defaults = getEventFormDefaults(editingEvent)
  return <>
    <EventTextFields defaults={defaults} t={t} />
    <EventBannerField bannerInputRef={bannerInputRef} isEdit={Boolean(editingEvent)} currentBannerUrl={editingEvent?.bannerUrl} t={t} />
    <EventScheduleFields dateError={dateError} dateWarning={dateWarning} time={defaults.time} changeEventTime={changeEventTime} linkAmenity={linkAmenity} capacity={defaults.capacity} t={t} />
  </>
}

const EventOrganizerField = ({ editingEvent, members, t }) => (
  <div className="form-group">
    <label className="form-label">{t('adminEvents.modal.organizerLabel')}</label>
    <select name="organizerId" className="form-field" defaultValue={editingEvent?.organizerId || ''} required>
      <option value="">{t('adminEvents.modal.organizerPlaceholder')}</option>
      {members.map(member => <option key={member.id} value={member.id}>{member.displayName || member.email}</option>)}
    </select>
  </div>
)

// The event's current (or prefilled) venue stays selectable even if it was since
// marked unavailable or deleted; otherwise the required select would block saving.
const getVenueOptions = (eventSpaces, amenities, currentId) => {
  if (!currentId || eventSpaces.some(amenity => amenity.id === currentId)) return eventSpaces
  return [{ id: currentId, name: getAmenityName(amenities, currentId) }, ...eventSpaces]
}

// Mirrors the Event Hall points of the published Event Guidelines.
const HALL_REQUIREMENTS = ['hallRequirementLuma', 'hallRequirementSetup', 'hallRequirementFees']

const EventHallFields = ({ editingEvent, prefillAmenityId, amenities, checkEventHall, t }) => {
  const eventSpaces = getEventSpaces(amenities)
  const currentVenueId = getEventVenueId(editingEvent) || prefillAmenityId
  const selectedAmenityId = currentVenueId || getDefaultEventSpace(eventSpaces)?.id || ''
  const venueOptions = getVenueOptions(eventSpaces, amenities, currentVenueId)

  return <>
    <div className="event-hall-notice"><p><strong>{t('memberEvents.modal.hallRequirementsTitle')}</strong></p><ul>{HALL_REQUIREMENTS.map(key => <li key={key}>{t(`memberEvents.modal.${key}`)}</li>)}</ul></div>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.preferredAmenityLabel')}</label>
      {/* Keyed so the default re-applies once amenities finish loading. */}
      <select key={selectedAmenityId} name="amenityId" className="form-field" defaultValue={selectedAmenityId} onChange={(event) => checkEventHall(event.target.form)} required>
        <option value="">{t('memberEvents.modal.preferredAmenityPlaceholder')}</option>
        {venueOptions.map(amenity => <option key={amenity.id} value={amenity.id}>{amenity.name}</option>)}
      </select>
    </div>
    <div className="form-group">
      <label className="form-label">{t('memberEvents.modal.additionalNotesLabel')}</label>
      <input type="text" name="amenityNote" className="form-field" placeholder={t('memberEvents.modal.additionalNotesPlaceholder')} defaultValue={editingEvent?.amenityNote || ''} />
    </div>
  </>
}

const EventHallRequestToggle = ({ linkAmenity, setEventHallRequest, t }) => (
  <div className="form-group">
    <label className="form-checkbox">
      <input
        type="checkbox"
        checked={linkAmenity}
        onChange={(event) => setEventHallRequest(event.target.checked)}
      />
      <span>{t('memberEvents.modal.requestHallLabel')}</span>
    </label>
  </div>
)

// Admin copy never says "submit for approval": admin events are created approved
// and admin edits keep the status.
const getModalCopyKeys = ({ isEdit, isAdmin, isSubmitting }) => {
  if (isAdmin) {
    return {
      title: isEdit ? 'adminEvents.modal.editTitle' : 'adminEvents.modal.createTitle',
      description: null,
      submit: isSubmitting ? 'common.saving' : isEdit ? 'common.save' : 'common.create'
    }
  }
  return {
    title: isEdit ? 'memberEvents.modal.editTitle' : 'memberEvents.modal.title',
    description: isEdit ? 'memberEvents.modal.editDescription' : 'memberEvents.modal.description',
    submit: isSubmitting ? 'memberEvents.modal.submitting' : isEdit ? 'memberEvents.modal.save' : 'memberEvents.modal.submit'
  }
}

// Shared create/edit form for members and admins. `isAdmin` switches on the
// admin view (organizer picker, admin copy); `requireGuidelines` gates a
// member's new event behind the guidelines acknowledgement.
const EventFormModal = ({
  isModalOpen, editingEvent, requireGuidelines, hasAcceptedGuidelines, setHasAcceptedGuidelines,
  linkAmenity, prefillAmenityId, amenities, isAdmin, members, dateError, dateWarning,
  changeEventTime, fillEventTime, checkEventHall, bannerInputRef, isSubmitting,
  setEventHallRequest, resetEventModal, handleSubmit, t
}) => {
  const isEdit = Boolean(editingEvent)
  const needsGuidelines = requireGuidelines && !isEdit
  const copy = getModalCopyKeys({ isEdit, isAdmin, isSubmitting })
  const formRef = useRef(null)
  // Runs after the form and its venue select are in the page: when the form
  // opens (an edited event's stored time may already break a rule), when Hub
  // space is ticked or unticked, and when the venues finish loading.
  useEffect(() => {
    if (isModalOpen && formRef.current) checkEventHall(formRef.current)
  }, [isModalOpen, checkEventHall])
  return (
    <Modal
      isOpen={isModalOpen}
      onClose={resetEventModal}
      title={t(copy.title)}
    >
      {copy.description && <p className="modal-description">{t(copy.description)}</p>}
      <form ref={formRef} onSubmit={handleSubmit}>
        {needsGuidelines && <EventGuidelinesAcknowledgement hasAcceptedGuidelines={hasAcceptedGuidelines} setHasAcceptedGuidelines={setHasAcceptedGuidelines} t={t} />}
        <fieldset className="event-create-fieldset" disabled={needsGuidelines && !hasAcceptedGuidelines}>
          {!isEdit && <EventImportField fillEventTime={fillEventTime} t={t} />}
          <EventDetailsFields editingEvent={editingEvent} dateError={dateError} dateWarning={dateWarning} changeEventTime={changeEventTime} bannerInputRef={bannerInputRef} linkAmenity={linkAmenity} t={t} />
          {isAdmin && <EventOrganizerField editingEvent={editingEvent} members={members} t={t} />}
          <EventHallRequestToggle linkAmenity={linkAmenity} setEventHallRequest={setEventHallRequest} t={t} />
          {linkAmenity && <EventHallFields editingEvent={editingEvent} prefillAmenityId={prefillAmenityId} amenities={amenities} checkEventHall={checkEventHall} t={t} />}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={isSubmitting || !!dateError}>{t(copy.submit)}</button>
          </div>
        </fieldset>
        <div className="form-actions form-actions-outside"><button type="button" className="btn btn-secondary" onClick={resetEventModal} disabled={isSubmitting}>{t('common.close')}</button></div>
      </form>
    </Modal>
  )
}

export default EventFormModal
