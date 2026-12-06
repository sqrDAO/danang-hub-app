import EventCard from '../../../components/event/EventCard'
import { isOutsideHallHours } from '../../../components/event/eventFields'

const EventCardActions = ({
  event,
  t,
  onApprove,
  onReject,
  onPromoteWaitlist,
  onEdit,
  onDelete,
  approvePending,
  rejectPending,
  promotePending,
  deletePending,
}) => (
  <div className="event-actions">
    {event.status === 'pending' && (
      <>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => onApprove(event)}
          disabled={approvePending}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <span>✓</span>
            <span>{t('common.approve')}</span>
          </span>
        </button>
        <button
          className="btn btn-danger btn-sm"
          onClick={() => onReject(event)}
          disabled={rejectPending}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <span>✗</span>
            <span>{t('common.reject')}</span>
          </span>
        </button>
      </>
    )}
    {event.status === 'approved' && new Date(event.date) > new Date() && (
      <>
        {event.waitlist && event.waitlist.length > 0 && (
          <button
            className="btn btn-primary btn-sm"
            onClick={() => onPromoteWaitlist(event.id)}
            disabled={promotePending}
          >
            {t('adminEvents.promoteWaitlist')}
          </button>
        )}
        <button
          className="btn btn-danger btn-sm"
          onClick={() => onReject(event, true)}
          disabled={rejectPending}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <span>✗</span>
            <span>{t('common.reject')}</span>
          </span>
        </button>
      </>
    )}
    <button
      className="btn btn-secondary btn-sm"
      onClick={() => onEdit(event)}
    >
      {t('common.edit')}
    </button>
    <button
      className="btn btn-danger btn-sm"
      onClick={() => onDelete(event.id)}
      disabled={deletePending}
    >
      {t('common.delete')}
    </button>
  </div>
)

export const AdminEventCard = ({ event, amenities, t, onShowHost, onOpenDetails, onShowRegistrants, ...actionProps }) => (
  <EventCard
    event={event}
    view="admin"
    onOpen={onOpenDetails}
    onShowHost={onShowHost}
    onShowRegistrants={onShowRegistrants}
    context={event.status === 'pending' && isOutsideHallHours(event, amenities) && (
      <p className="ecard-note ecard-note-warning">{t('adminEvents.outsideHours')}</p>
    )}
    actions={<EventCardActions event={event} t={t} {...actionProps} />}
  />
)
