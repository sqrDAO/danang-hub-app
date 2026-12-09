import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import Layout from '../../components/Layout'
import EventDetailModal from '../../components/event/EventDetailModal'
import EventRegistrantsModal from '../../components/event/EventRegistrantsModal'
import EventFormModal from '../../components/event/EventFormModal'
import { getEventVenueId, readEventTime, getFormDuration } from '../../components/event/eventFields'
import { useEventHallCheck } from '../../components/event/useEventHallCheck'
import { isPendingFor } from '../../utils/mutationTarget'
import { parseHubDateTime } from '../../utils/timezone'
import {
  buildEventData,
  submitCreateEvent,
  submitUpdateEvent,
  getApproveMessage,
  useAdminEventMutations
} from './events/adminEventActions'
import { useAdminEventsData } from './events/useAdminEventsData'
import { AdminEventCard } from './events/AdminEventCard'
import { HostProfileModal } from '../../components/event/HostProfileModal'
import './Events.css'
import '../member/Profile.css'

const AdminEvents = () => {
  const { t } = useTranslation()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isCreateMode, setIsCreateMode] = useState(true)
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [activeTab, setActiveTab] = useState('pending') // 'pending', 'approved', 'all'
  const [isSubmitting, setIsSubmitting] = useState(false)
  const bannerInputRef = useRef(null)
  const { allEvents, pendingEvents, members, membersLoading, membersError, amenities, isLoading } = useAdminEventsData()
  const {
    linkAmenity, dateError, dateWarning,
    checkEventHall, setEventHallRequest, changeEventTime, fillEventTime, resetEventHallCheck
  } = useEventHallCheck(t, amenities)

  const resetForm = () => {
    setSelectedEvent(null)
    setIsCreateMode(true)
    resetEventHallCheck()
    if (bannerInputRef.current) {
      bannerInputRef.current.value = ''
    }
  }

  const {
    createMutation,
    updateMutation,
    approveMutation,
    rejectMutation,
    promoteWaitlistMutation,
    deleteMutation
  } = useAdminEventMutations({ t, setIsModalOpen, resetForm, setIsSubmitting })

  const handleCreate = () => {
    setIsCreateMode(true)
    setSelectedEvent(null)
    resetEventHallCheck(true)
    setIsModalOpen(true)
  }

  const handleEdit = (event) => {
    setIsCreateMode(false)
    setSelectedEvent(event)
    resetEventHallCheck(Boolean(getEventVenueId(event)), getFormDuration(event))
    setIsModalOpen(true)
  }

  const handleDelete = async (id) => {
    if (isPendingFor(deleteMutation, id)) return
    if (window.confirm(t('adminEvents.confirmDelete'))) {
      await deleteMutation.mutateAsync(id)
    }
  }

  const handleApprove = async (event) => {
    if (isPendingFor(approveMutation, event.id)) return
    if (window.confirm(getApproveMessage(event, t))) {
      await approveMutation.mutateAsync({ eventId: event.id, expectedRevision: event.revision || 1 })
    }
  }

  const handleReject = async (event, isApproved = false) => {
    if (isPendingFor(rejectMutation, event.id)) return
    if (isApproved && !window.confirm(t('adminEvents.confirmRejectApproved'))) return
    const reason = prompt(t('adminEvents.rejectReason'))
    if (reason !== null) {
      await rejectMutation.mutateAsync({
        eventId: event.id,
        expectedRevision: event.revision || 1,
        reason
      })
    }
  }

  const handlePromoteWaitlist = async (eventId) => {
    if (isPendingFor(promoteWaitlistMutation, eventId)) return
    const count = prompt(t('adminEvents.promoteCount'), '1')
    if (count && !isNaN(count)) {
      await promoteWaitlistMutation.mutateAsync({ eventId, count: parseInt(count) })
    }
  }

  const [hostModalMember, setHostModalMember] = useState(null)
  const [detailEvent, setDetailEvent] = useState(null)
  const [registrantsEvent, setRegistrantsEvent] = useState(null)

  // Admin still keeps the full members list for the organizer <select>, so the
  // pre-fetched roster doubles as the host-modal and registrants-modal source.
  const getOrganizer = (organizerId) => members.find(m => m.id === organizerId)
  // A deleted organizer (#395) has no profile to open: their name shows as text.
  const showHost = (hostEvent) => setHostModalMember(getOrganizer(hostEvent.organizerId))
  const hostLinkFor = (event) =>
    (membersLoading || getOrganizer(event.organizerId) ? showHost : undefined)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)
    const formData = new FormData(e.target)
    const eventDate = parseHubDateTime(readEventTime(formData).start)

    if (!checkEventHall(e.target)) {
      setIsSubmitting(false)
      return
    }

    const data = buildEventData({ formData, eventDate, isCreateMode, members, linkAmenity })
    const ctx = { bannerInputRef, t, setIsSubmitting, createMutation, updateMutation, selectedEvent }

    if (isCreateMode) {
      await submitCreateEvent(data, ctx)
    } else {
      await submitUpdateEvent(data, ctx)
    }
  }

  // Filter events based on active tab
  const getFilteredEvents = () => {
    switch (activeTab) {
      case 'pending':
        return pendingEvents
      case 'approved':
        return allEvents.filter(e => e.status === 'approved')
      default:
        return allEvents
    }
  }

  const filteredEvents = getFilteredEvents()

  if (isLoading) {
    return (
      <Layout isAdmin>
        <div className="container admin-events-page">
          <div className="spinner"></div>
        </div>
      </Layout>
    )
  }

  return (
    <Layout isAdmin>
      <div className="container admin-events-page">
        <div className="page-header">
          <h1 className="page-title">{t('adminEvents.title')}</h1>
          <button className="btn btn-primary" onClick={handleCreate}>
            {t('adminEvents.createEvent')}
          </button>
        </div>

        {/* Pending Events Alert */}
        {pendingEvents.length > 0 && (
          <div className="pending-alert glass">
            <span className="alert-icon">⏳</span>
            <span>{t('adminEvents.pendingAlert', { count: pendingEvents.length })}</span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="tabs">
          <button
            className={`tab ${activeTab === 'pending' ? 'active' : ''}`}
            onClick={() => setActiveTab('pending')}
          >
            {t('adminEvents.tabPending')} ({pendingEvents.length})
          </button>
          <button
            className={`tab ${activeTab === 'approved' ? 'active' : ''}`}
            onClick={() => setActiveTab('approved')}
          >
            {t('adminEvents.tabApproved')} ({allEvents.filter(e => e.status === 'approved').length})
          </button>
          <button
            className={`tab ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            {t('adminEvents.tabAll')} ({allEvents.length})
          </button>
        </div>

        <div className="events-grid">
          {filteredEvents.length > 0 ? (
            filteredEvents.map(event => (
              <AdminEventCard
                key={event.id}
                event={event}
                amenities={amenities}
                t={t}
                onShowHost={hostLinkFor(event)}
                onOpenDetails={setDetailEvent}
                onShowRegistrants={setRegistrantsEvent}
                onApprove={handleApprove}
                onReject={handleReject}
                onPromoteWaitlist={handlePromoteWaitlist}
                onEdit={handleEdit}
                onDelete={handleDelete}
                approvePending={isPendingFor(approveMutation, event.id)}
                rejectPending={isPendingFor(rejectMutation, event.id)}
                promotePending={isPendingFor(promoteWaitlistMutation, event.id)}
                deletePending={isPendingFor(deleteMutation, event.id)}
              />
            ))
          ) : (
            <p className="empty-state">{t('adminEvents.noEventsInCategory')}</p>
          )}
        </div>

        <EventFormModal
          isModalOpen={isModalOpen}
          editingEvent={selectedEvent}
          linkAmenity={linkAmenity}
          prefillAmenityId={null}
          amenities={amenities}
          members={members}
          isAdmin
          dateError={dateError}
          dateWarning={dateWarning}
          changeEventTime={changeEventTime}
          fillEventTime={fillEventTime}
          checkEventHall={checkEventHall}
          bannerInputRef={bannerInputRef}
          isSubmitting={isSubmitting}
          setEventHallRequest={setEventHallRequest}
          resetEventModal={() => {
            setIsModalOpen(false)
            resetForm()
          }}
          handleSubmit={handleSubmit}
          t={t}
        />

        <EventDetailModal
          event={detailEvent}
          onClose={() => setDetailEvent(null)}
          amenities={amenities}
          onShowHost={detailEvent && hostLinkFor(detailEvent)}
          onShowRegistrants={setRegistrantsEvent}
          view="admin"
        />

        <EventRegistrantsModal
          event={registrantsEvent}
          members={members}
          membersLoading={membersLoading}
          membersError={membersError}
          onClose={() => setRegistrantsEvent(null)}
          onShowMember={setHostModalMember}
        />

        <HostProfileModal member={hostModalMember} onClose={() => setHostModalMember(null)} fallbackTitle={t('memberEvents.host')} />
      </div>
    </Layout>
  )
}

export default AdminEvents
