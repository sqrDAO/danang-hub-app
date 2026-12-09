import { useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import Layout from '../../components/Layout'
import EventDetailModal from '../../components/event/EventDetailModal'
import EventFormModal from '../../components/event/EventFormModal'
import { pendingTargetId } from '../../utils/mutationTarget'
import { useTranslation } from 'react-i18next'
import { filterUpcomingEvents, filterPastEvents } from './events/eventLists'
import { useEventsQueries } from './events/useEventsQueries'
import { MyEventsSection } from './events/MyEventsSection'
import { UpcomingEventsSection } from './events/UpcomingEventsSection'
import { PastEventsSection } from './events/PastEventsSection'
import { HostProfileModal } from '../../components/event/HostProfileModal'
import { useMemberEventModal } from './events/useMemberEventModal'
import { useMemberEventInteractions } from './events/useMemberEventInteractions'
import { useMemberEventQueryActions } from './events/useMemberEventQueryActions'
import './Events.css'
import './Profile.css'

const MemberEvents = () => {
  const { t } = useTranslation()
  const { currentUser, userProfile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const processedActionRef = useRef(null)

  const {
    upcomingEventsData,
    isLoadingEvents,
    eventsError,
    approvedEvents,
    myEvents,
    amenities,
    isLoadingAmenities,
  } = useEventsQueries(currentUser)

  const {
    isModalOpen, editingEvent, hasAcceptedGuidelines, linkAmenity, prefillAmenityId,
    dateError, dateWarning, isSubmitting, setHasAcceptedGuidelines,
    setEventHallRequest, changeEventTime, fillEventTime, checkEventHall, resetEventModal, handleSubmit,
    handleOpenCreateModal, openCreateForAmenity, handleEditMyEvent, bannerInputRef,
    deleteMutation
  } = useMemberEventModal({ t, currentUser, userProfile, amenities })

  const interactions = useMemberEventInteractions({
    t,
    currentUser,
    processedActionRef,
    searchParams,
    setSearchParams,
    deleteMutation
  })

  useMemberEventQueryActions({
    currentUser,
    searchParams,
    setSearchParams,
    openCreateForAmenity,
    handleOpenCreateModal,
    t,
    isLoadingEvents,
    isLoadingAmenities,
    upcomingEventsData,
    approvedEvents,
    processedActionRef,
    actions: interactions
  })

  const {
    registerMutation,
    unregisterMutation,
    waitlistMutation,
    removeWaitlistMutation,
    handleRegister,
    handleUnregister,
    handleJoinWaitlist,
    handleLeaveWaitlist,
    hostModalMember,
    setHostModalMember,
    detailEvent,
    setDetailEvent,
    openDetails,
    handleDeleteMyEvent,
    hostLinkFor
  } = interactions

  const upcomingEvents = filterUpcomingEvents(upcomingEventsData)
  const pastEvents = filterPastEvents(approvedEvents)

  return (
    <Layout>
      <div className="container member-events-page">
        <div className="page-header">
          <div className="page-header-content">
            <h1 className="page-title">{t('memberEvents.title')}</h1>
            <p className="page-subtitle">{t('memberEvents.subtitle')}</p>
          </div>
          <button className="btn btn-primary" onClick={handleOpenCreateModal}>
            {t('memberEvents.createEvent')}
          </button>
        </div>

        {/* My Created Events */}
        <MyEventsSection
          myEvents={myEvents}
          onDelete={handleDeleteMyEvent}
          onEdit={handleEditMyEvent}
          onOpenDetails={openDetails}
          deletingId={pendingTargetId(deleteMutation)}
          t={t}
        />

        {/* Upcoming Events (Approved) */}
        <UpcomingEventsSection
          isLoadingEvents={isLoadingEvents}
          eventsError={eventsError}
          upcomingEvents={upcomingEvents}
          approvedEvents={approvedEvents}
          currentUserId={currentUser?.uid}
          hostLinkFor={hostLinkFor}
          onOpenDetails={openDetails}
          handlers={{
            onRegister: handleRegister,
            onUnregister: handleUnregister,
            onJoinWaitlist: handleJoinWaitlist,
            onLeaveWaitlist: handleLeaveWaitlist,
            registeringId: pendingTargetId(registerMutation),
            unregisteringId: pendingTargetId(unregisterMutation),
            joiningWaitlistId: pendingTargetId(waitlistMutation),
            leavingWaitlistId: pendingTargetId(removeWaitlistMutation),
          }}
          t={t}
        />

        {/* Past Events */}
        <PastEventsSection
          pastEvents={pastEvents}
          currentUserId={currentUser?.uid}
          hostLinkFor={hostLinkFor}
          onOpenDetails={openDetails}
          t={t}
        />

        <EventFormModal
          isModalOpen={isModalOpen}
          editingEvent={editingEvent}
          requireGuidelines
          hasAcceptedGuidelines={hasAcceptedGuidelines}
          setHasAcceptedGuidelines={setHasAcceptedGuidelines}
          linkAmenity={linkAmenity}
          prefillAmenityId={prefillAmenityId}
          amenities={amenities}
          dateError={dateError}
          dateWarning={dateWarning}
          changeEventTime={changeEventTime}
          fillEventTime={fillEventTime}
          checkEventHall={checkEventHall}
          bannerInputRef={bannerInputRef}
          isSubmitting={isSubmitting}
          setEventHallRequest={setEventHallRequest}
          resetEventModal={resetEventModal}
          handleSubmit={handleSubmit}
          t={t}
        />

        <EventDetailModal
          event={detailEvent?.event}
          view={detailEvent?.view}
          onClose={() => setDetailEvent(null)}
          onShowHost={detailEvent?.event && hostLinkFor(detailEvent.event)}
        />

        <HostProfileModal member={hostModalMember} onClose={() => setHostModalMember(null)} fallbackTitle={t('memberEvents.host')} />
      </div>
    </Layout>
  )
}

export default MemberEvents
