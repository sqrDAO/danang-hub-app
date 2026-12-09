import EventCard from '../../../components/event/EventCard'
import { hasEventPage } from '../../../components/event/eventFields'
import { isEventFull } from '../../../utils/eventRegistrationAction'
import { isEventRegistered, isOnEventWaitlist, getEventWaitlistPosition } from './eventLists'

// Registered or waitlisted: a quiet status with a small way out, so it doesn't
// compete with Register on the other cards. An event with its own page keeps a
// way back to it, since only a sign-up there counts.
const EventActionStatus = ({ event, status, actionLabel, onAction, pending, t }) => (
  <div className="event-actions event-action-status">
    <span>{status}</span>
    {hasEventPage(event) && (
      <a href={event.eventLink} target="_blank" rel="noopener noreferrer" className="event-action-link">
        {t('memberEvents.openEventPage')}
      </a>
    )}
    <button type="button" className="event-action-link" onClick={onAction} disabled={pending}>
      {actionLabel}
    </button>
  </div>
)

const getRegisterLabelKey = (withPage, full) => {
  if (withPage) return 'memberEvents.registerOnEventPage'
  return full ? 'memberEvents.eventFull' : 'memberEvents.registerForEvent'
}

// Hub capacity and the waitlist apply only to an event without its own page.
const RegisterActions = ({ event, full, handlers, t }) => {
  const withPage = hasEventPage(event)
  const blocked = full && !withPage
  return (
    <div className="event-actions">
      <button
        className="btn btn-primary btn-full-width btn-large"
        onClick={() => handlers.onRegister(event)}
        disabled={blocked || handlers.registeringId === event.id}
      >
        {t(getRegisterLabelKey(withPage, full))}
      </button>
      {blocked && (
        <button
          className="btn btn-secondary btn-full-width"
          onClick={() => handlers.onJoinWaitlist(event.id)}
          disabled={handlers.joiningWaitlistId === event.id}
          style={{ marginTop: '0.5rem' }}
        >
          {t('memberEvents.joinWaitlist')}
        </button>
      )}
    </div>
  )
}

const UpcomingEventActions = ({ event, registered, onWaitlist, full, handlers, t }) => {
  if (registered) {
    return (
      <EventActionStatus
        event={event}
        status={t('memberEvents.registeredStatus')}
        actionLabel={t('memberEvents.unregisterLink')}
        onAction={() => handlers.onUnregister(event.id)}
        pending={handlers.unregisteringId === event.id}
        t={t}
      />
    )
  }
  if (onWaitlist) {
    return (
      <EventActionStatus
        event={event}
        status={t('memberEvents.waitlistStatus')}
        actionLabel={t('memberEvents.leaveWaitlistLink')}
        onAction={() => handlers.onLeaveWaitlist(event.id)}
        pending={handlers.leavingWaitlistId === event.id}
        t={t}
      />
    )
  }
  return <RegisterActions event={event} full={full} handlers={handlers} t={t} />
}

const UpcomingEventContext = ({ isMyEvent, waitlistPosition, t }) => (
  <>
    {isMyEvent && <p className="ecard-note ecard-note-accent">{t('eventCard.organizerYou')}</p>}
    {waitlistPosition && (
      <p className="ecard-note ecard-note-accent">{t('memberEvents.yourPosition', { position: waitlistPosition })}</p>
    )}
  </>
)

const UpcomingEventCard = ({ event, currentUserId, hostLinkFor, onOpenDetails, handlers, t }) => {
  const waitlistPosition = getEventWaitlistPosition(event, currentUserId)
  const isMyEvent = event.organizerId === currentUserId
  return (
    <EventCard
      event={event}
      view="member"
      onOpen={onOpenDetails}
      onShowHost={hostLinkFor(event)}
      context={(isMyEvent || waitlistPosition) && (
        <UpcomingEventContext isMyEvent={isMyEvent} waitlistPosition={waitlistPosition} t={t} />
      )}
      actions={
        <UpcomingEventActions
          event={event}
          registered={isEventRegistered(event, currentUserId)}
          onWaitlist={isOnEventWaitlist(event, currentUserId)}
          full={isEventFull(event)}
          handlers={handlers}
          t={t}
        />
      }
    />
  )
}

export const UpcomingEventsSection = ({ isLoadingEvents, eventsError, upcomingEvents, approvedEvents, currentUserId, hostLinkFor, onOpenDetails, handlers, t }) => (
  <div className="events-section glass">
    <div className="section-header">
      <h2 className="section-title">{t('memberEvents.upcomingEvents')}</h2>
      {upcomingEvents.length > 0 && (
        <p className="section-description">{t('memberEvents.upcomingEventsDesc')}</p>
      )}
    </div>
    {isLoadingEvents ? (
      <p className="empty-state">{t('memberEvents.loadingEvents')}</p>
    ) : eventsError ? (
      <p className="empty-state" style={{ color: '#ef4444' }}>
        {t('memberEvents.errorLoadingEvents')}
        {import.meta.env.DEV && (
          <div style={{ fontSize: '0.875rem', marginTop: '0.5rem' }}>
            {eventsError.message}
          </div>
        )}
      </p>
    ) : upcomingEvents.length > 0 ? (
      <div className="events-grid">
        {upcomingEvents.map(event => (
          <UpcomingEventCard
            key={event.id}
            event={event}
            currentUserId={currentUserId}
            hostLinkFor={hostLinkFor}
            onOpenDetails={onOpenDetails}
            handlers={handlers}
            t={t}
          />
        ))}
      </div>
    ) : (
      <div>
        <p className="empty-state">{t('memberEvents.noUpcomingEvents')}</p>
        {approvedEvents.length > 0 && (
          <p className="empty-state" style={{ fontSize: '0.875rem', marginTop: '0.5rem', color: '#a1a1aa' }}>
            {t('memberEvents.approvedButNoneUpcoming', { count: approvedEvents.length })}
          </p>
        )}
      </div>
    )}
  </div>
)
