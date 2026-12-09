import EventCard from '../../../components/event/EventCard'
import { isEventRegistered } from './eventLists'

const PastEventCard = ({ event, currentUserId, hostLinkFor, onOpenDetails, t }) => (
  <EventCard
    event={event}
    view="member"
    onOpen={onOpenDetails}
    onShowHost={hostLinkFor(event)}
    past
    context={isEventRegistered(event, currentUserId) && (
      <p className="ecard-note ecard-note-success">{t('memberEvents.attended')}</p>
    )}
  />
)

export const PastEventsSection = ({ pastEvents, currentUserId, hostLinkFor, onOpenDetails, t }) => (
  <div className="events-section glass">
    <div className="section-header">
      <h2 className="section-title">{t('memberEvents.pastEvents')}</h2>
    </div>
    {pastEvents.length > 0 ? (
      <div className="events-grid">
        {pastEvents.map(event => (
          <PastEventCard
            key={event.id}
            event={event}
            currentUserId={currentUserId}
            hostLinkFor={hostLinkFor}
            onOpenDetails={onOpenDetails}
            t={t}
          />
        ))}
      </div>
    ) : (
      <p className="empty-state">{t('memberEvents.noPastEvents')}</p>
    )}
  </div>
)
