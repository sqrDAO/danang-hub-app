import EventCard from '../../../components/event/EventCard'
import { isFutureEvent } from './eventLists'

const MyEventActions = ({ event, onDelete, onEdit, deletePending, t }) => (
  <div className="event-actions">
    {isFutureEvent(event) && (
      <button className="btn btn-secondary btn-full-width" onClick={() => onEdit(event)}>
        {event.status === 'rejected' ? t('memberEvents.editResubmit') : t('common.edit')}
      </button>
    )}
    {event.status === 'pending' && !event.everApproved && (
      <button
        className="btn btn-danger btn-full-width"
        onClick={() => onDelete(event.id)}
        disabled={deletePending}
      >
        {t('memberEvents.cancelRequest')}
      </button>
    )}
    {event.status === 'approved' && (
      <p className="event-approved-note">{t('memberEvents.eventLive')}</p>
    )}
  </div>
)

const MyEventCard = ({ event, onDelete, onEdit, onOpenDetails, deletePending, t }) => (
  <EventCard
    event={event}
    view="organizer"
    onOpen={onOpenDetails}
    actions={<MyEventActions event={event} onDelete={onDelete} onEdit={onEdit} deletePending={deletePending} t={t} />}
  />
)

export const MyEventsSection = ({ myEvents, onDelete, onEdit, onOpenDetails, deletingId, t }) => {
  if (myEvents.length === 0) return null
  return (
    <div className="events-section glass">
      <div className="section-header">
        <h2 className="section-title">{t('memberEvents.myEventRequests')}</h2>
        <p className="section-description">{t('memberEvents.myEventRequestsDesc')}</p>
      </div>
      <div className="events-grid">
        {myEvents.map(event => (
          <MyEventCard
            key={event.id}
            event={event}
            onDelete={onDelete}
            onEdit={onEdit}
            onOpenDetails={onOpenDetails}
            deletePending={deletingId === event.id}
            t={t}
          />
        ))}
      </div>
    </div>
  )
}
