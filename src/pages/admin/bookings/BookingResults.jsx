import { useTranslation } from 'react-i18next'
import { bookingMemberName } from '../../../utils/deletedMember'
import { formatBookingDateTime } from '../../../utils/timezone'
import { rangeOverlapsClosure, getUpcomingHubClosures } from '../../../utils/hubClosures'
import { deskPlanBadgeKey, isDeskPlan } from '../../../utils/deskPlans'
import { isPendingRenewal } from '../../../utils/renewals'

// Bookings made before a closure was announced still sit in the collection.
// They are flagged, never touched: cancelling is an admin decision, and it
// already notifies the member through the normal status-change path.
const ACTIONABLE_BOOKING_STATUSES = new Set(['pending', 'approved', 'checked-in'])

const isActionableClosure = (booking, closure) =>
  ACTIONABLE_BOOKING_STATUSES.has(booking.status) &&
  getUpcomingHubClosures().some(upcoming => upcoming.id === closure.id)

const ClosureBadge = ({ booking, t }) => {
  const closure = rangeOverlapsClosure(booking.startTime, booking.endTime)
  // The admin list spans a year in both directions, so an unbounded badge
  // would mark every past booking on a closed date forever — under a banner
  // telling the admin to cancel them. Flag only what is still actionable.
  if (!closure || !isActionableClosure(booking, closure)) return null
  return (
    <span className="closure-badge-admin" title={t(closure.labelKey)}>
      {t('closures.badge')}
    </span>
  )
}

const getAmenityName = (amenities, amenityId) => {
  const amenity = amenities.find(a => a.id === amenityId)
  return amenity?.name || amenityId
}

const isSameDayAsBooking = (booking) => {
  if (!booking?.startTime) return false
  const bookingDate = new Date(booking.startTime)
  const today = new Date()
  return bookingDate.toDateString() === today.toDateString()
}

const BookingRowActions = ({
  booking,
  t,
  onStatusChange,
  onCheckIn,
  onCheckOut,
  onDelete,
  statusPending,
  checkInPending,
  checkOutPending,
  deletePending,
}) => {
  const sameDay = isSameDayAsBooking(booking)
  return (
    <>
      {booking.status === 'pending' && (
        <>
          {/* Renewal days are approved as a plan, from the Renewals panel,
              which re-checks each day's seat. */}
          {!isPendingRenewal(booking) && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => onStatusChange(booking, 'approved')}
              disabled={statusPending}
            >
              {t('common.approve')}
            </button>
          )}
          <button
            className="btn btn-danger btn-sm"
            onClick={() => onStatusChange(booking, 'cancelled')}
            disabled={statusPending}
          >
            {t('common.reject')}
          </button>
        </>
      )}
      {booking.status === 'approved' && (
        <button
          className="btn btn-primary btn-sm"
          onClick={() => onCheckIn(booking.id)}
          disabled={!sameDay || checkInPending}
          title={!sameDay ? t('adminBookings.checkInSameDay') : undefined}
        >
          {t('adminBookings.checkIn')}
        </button>
      )}
      {booking.status === 'checked-in' && (
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => onCheckOut(booking.id)}
          disabled={!sameDay || checkOutPending}
          title={!sameDay ? t('adminBookings.checkOutSameDay') : undefined}
        >
          {t('adminBookings.checkOut')}
        </button>
      )}
      <button
        className="btn btn-danger btn-sm"
        onClick={() => onDelete(booking.id)}
        disabled={deletePending}
      >
        {t('common.delete')}
      </button>
    </>
  )
}

function McpSource({ booking }) {
  const { t } = useTranslation()
  return booking.source === 'mcp' ? <span className="fixed-desk-badge-admin">{t('mcp.source')}</span> : null
}

export const BookingResults = ({
  paginatedBookings,
  members,
  amenities,
  locale,
  t,
  handleStatusChange,
  handleCheckIn,
  handleCheckOut,
  handleDelete,
  rowPending,
}) => (
  <>
    <table className="bookings-table">
      <thead>
        <tr>
          <th>{t('adminBookings.member')}</th>
          <th>{t('adminBookings.amenity')}</th>
          <th>{t('adminBookings.startTime')}</th>
          <th>{t('adminBookings.endTime')}</th>
          <th>{t('adminBookings.status')}</th>
          <th>{t('adminBookings.actions')}</th>
        </tr>
      </thead>
      <tbody>
        {paginatedBookings.map(booking => (
          <tr key={booking.id}>
            <td>{bookingMemberName(members, booking.memberId, t('common.deletedAccount'))}</td>
            <td>
              {getAmenityName(amenities, booking.amenityId)}
              {isDeskPlan(booking.planType) && (
                <span className="fixed-desk-badge-admin">{t(deskPlanBadgeKey(booking.planType))}</span>
              )}
              <McpSource booking={booking} />
              <ClosureBadge booking={booking} t={t} />
            </td>
            <td>{formatBookingDateTime(booking.startTime, locale) || t('common.na')}</td>
            <td>{formatBookingDateTime(booking.endTime, locale) || t('common.na')}</td>
            <td>
              <span className={`status-badge ${booking.status}`}>
                {t(`status.${booking.status || 'pending'}`)}
              </span>
            </td>
            <td>
              <div className="action-buttons">
                <BookingRowActions
                  booking={booking}
                  t={t}
                  onStatusChange={handleStatusChange}
                  onCheckIn={handleCheckIn}
                  onCheckOut={handleCheckOut}
                  onDelete={handleDelete}
                  {...rowPending(booking.id)}
                />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>

    {/* Mobile Card Layout */}
    <div className="bookings-mobile-list">
      {paginatedBookings.map(booking => (
        <div key={booking.id} className="booking-card-mobile">
          <div className="booking-card-mobile-header">
            <div className="booking-card-mobile-title">
              {getAmenityName(amenities, booking.amenityId)}
              {isDeskPlan(booking.planType) && (
                <span className="fixed-desk-badge-admin">{t(deskPlanBadgeKey(booking.planType))}</span>
              )}
              <McpSource booking={booking} />
              <ClosureBadge booking={booking} t={t} />
            </div>
            <span className={`status-badge ${booking.status}`}>
              {t(`status.${booking.status || 'pending'}`)}
            </span>
          </div>
          <div className="booking-card-mobile-field">
            <div className="booking-card-mobile-label">{t('adminBookings.member')}</div>
            <div className="booking-card-mobile-value">{bookingMemberName(members, booking.memberId, t('common.deletedAccount'))}</div>
          </div>
          <div className="booking-card-mobile-field">
            <div className="booking-card-mobile-label">{t('adminBookings.startTime')}</div>
            <div className="booking-card-mobile-value">
              {formatBookingDateTime(booking.startTime, locale) || t('common.na')}
            </div>
          </div>
          <div className="booking-card-mobile-field">
            <div className="booking-card-mobile-label">{t('adminBookings.endTime')}</div>
            <div className="booking-card-mobile-value">
              {formatBookingDateTime(booking.endTime, locale) || t('common.na')}
            </div>
          </div>
          <div className="booking-card-mobile-actions">
            <BookingRowActions
              booking={booking}
              t={t}
              onStatusChange={handleStatusChange}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              onDelete={handleDelete}
              {...rowPending(booking.id)}
            />
          </div>
        </div>
      ))}
    </div>
  </>
)
