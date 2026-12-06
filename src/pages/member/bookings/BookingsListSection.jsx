import BookingCard from '../../../components/BookingCard'
import { PARTNER_DESK } from '../../../utils/deskPlans'

const BookingActions = ({ booking, t, onCancel, onDelete, cancelPending, deletePending }) => {
  const partnerDay = booking.status === 'approved' && booking.planType === PARTNER_DESK
  if (!partnerDay && booking.status !== 'pending') return null
  return (
    <div className="booking-actions">
      {partnerDay && (
        <button
          className="btn btn-danger btn-sm"
          onClick={() => onCancel(booking.id)}
          disabled={cancelPending}
        >
          {t('partnerDesk.cancelDay')}
        </button>
      )}
      {booking.status === 'pending' && (
        <>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => onCancel(booking.id)}
            disabled={cancelPending}
          >
            {t('common.cancel')}
          </button>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => onDelete(booking.id)}
            disabled={deletePending}
          >
            {t('common.delete')}
          </button>
        </>
      )}
    </div>
  )
}

export const BookingsListSection = ({
  title,
  emptyText,
  bookings,
  amenities,
  t,
  showActions,
  onCancel,
  onDelete,
  cancellingId,
  deletingId,
  onShowPass,
  now,
}) => (
  <div className="bookings-section glass">
    <div className="section-header">
      <h2 className="section-title">{title}</h2>
    </div>
    {bookings.length > 0 ? (
      <div className="bookings-list">
        {bookings.map(booking => (
          <BookingCard
            key={booking.id}
            booking={booking}
            amenity={amenities.find(a => a.id === booking.amenityId)}
            onShowPass={onShowPass}
            now={now}
          >
            {/* Today also holds bookings already under way or over: those keep
                no actions, as when they sat in Past. Same `now` as the split. */}
            {showActions && new Date(booking.startTime) > now && (
              <BookingActions
                booking={booking}
                t={t}
                onCancel={onCancel}
                onDelete={onDelete}
                cancelPending={cancellingId === booking.id}
                deletePending={deletingId === booking.id}
              />
            )}
          </BookingCard>
        ))}
      </div>
    ) : (
      <p className="empty-state">{emptyText}</p>
    )}
  </div>
)

// Hidden when empty, unlike the other lists, which show an empty state.
export const TodaySection = (props) =>
  props.bookings.length > 0 ? <BookingsListSection {...props} /> : null
