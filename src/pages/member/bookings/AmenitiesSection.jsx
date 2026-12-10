import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CardSkeleton } from '../../../components/LoadingSkeleton'
import { MONTHLY_DESK_HOURS, hubMonthResetsAt } from '../../../utils/monthlyHours'

// onRegisterFixedDesk is omitted for partner members: their desk is automatic.
const AmenityCard = ({ amenity, t, onBook, onShowPhotos, onRegisterFixedDesk }) => (
  <div className="amenity-card">
    {amenity.photos && amenity.photos.length > 0 ? (
      <button
        type="button"
        className="amenity-photo-preview amenity-photo-clickable"
        onClick={() => onShowPhotos(amenity)}
        aria-label={`View photos of ${amenity.name}`}
      >
        <img src={amenity.photos[0]} alt={amenity.name} loading="lazy" decoding="async" />
        {amenity.photos.length > 1 && (
          <span className="amenity-photo-count-badge">{amenity.photos.length}</span>
        )}
      </button>
    ) : (
      <div className="amenity-photo-placeholder">
        <span>{t('memberBookings.noPhoto')}</span>
      </div>
    )}
    <div className="amenity-header">
      <h3 className="amenity-name">{amenity.name}</h3>
      <span className="amenity-type">{amenity.type}</span>
    </div>
    <div className="amenity-info">
      <p>{t('memberBookings.capacity', { count: amenity.capacity || t('common.na') })}</p>
      {amenity.description && (
        <p className="amenity-description">{amenity.description}</p>
      )}
    </div>
    <div className="amenity-card-actions">
      <button
        className="btn btn-primary btn-book"
        onClick={() => onBook(amenity)}
      >
        {t('memberBookings.bookNow')}
      </button>
      {amenity.type === 'desk' && onRegisterFixedDesk && (
        <button
          className="btn btn-secondary btn-book"
          onClick={() => onRegisterFixedDesk(amenity)}
        >
          {t('fixedDesk.registerShort')}
        </button>
      )}
    </div>
  </div>
)

const oneDecimal = (hours) => Math.round(hours * 10) / 10

// The member's monthly desk allowance: hours left first, then a bar of hours used and when it resets.
// `hours` is null for exempt members (admins), who see nothing.
const DeskHoursUsed = ({ hours }) => {
  const { t, i18n } = useTranslation()
  if (hours === null) return null
  const used = oneDecimal(hours)
  const left = oneDecimal(Math.max(0, MONTHLY_DESK_HOURS - hours))
  const reset = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric', month: 'short', timeZone: 'Asia/Ho_Chi_Minh'
  }).format(hubMonthResetsAt())
  return (
    <div className={`desk-hours${left === 0 ? ' desk-hours--none-left' : ''}`}>
      <p className="desk-hours__label">{t('monthlyHours.label')}</p>
      <p className="desk-hours__value">{t('monthlyHours.left', { left })}</p>
      <progress
        className="desk-hours__bar"
        max={MONTHLY_DESK_HOURS}
        value={Math.min(hours, MONTHLY_DESK_HOURS)}
        aria-label={t('monthlyHours.bar')}
      />
      <p className="desk-hours__caption">
        {t('monthlyHours.usage', { used, limit: MONTHLY_DESK_HOURS, reset })}
      </p>
    </div>
  )
}

const EventHallHint = ({ show, t }) => (
  show ? (
    <p className="section-description">
      {t('memberBookings.eventHallHint')}{' '}
      <Link to="/member/events?action=create" className="event-hall-hint-link">{t('memberBookings.eventHallHintLink')}</Link>
    </p>
  ) : null
)

export const AmenitiesSection = ({ t, amenitiesLoading, availableAmenities, showEventHallHint, onBook, onShowPhotos, onRegisterFixedDesk, deskHoursUsed }) => (
  <div className="bookings-section glass">
    <div className="section-header">
      <h2 className="section-title">{t('memberBookings.availableAmenities')}</h2>
      <p className="section-description">{t('memberBookings.availableAmenitiesDesc')}</p>
      <EventHallHint show={showEventHallHint} t={t} />
      <DeskHoursUsed hours={deskHoursUsed} />
    </div>
    {amenitiesLoading ? (
      <CardSkeleton count={3} />
    ) : availableAmenities.length > 0 ? (
      <div className="amenities-grid">
        {availableAmenities.map(amenity => (
          <AmenityCard
            key={amenity.id}
            amenity={amenity}
            t={t}
            onBook={onBook}
            onShowPhotos={onShowPhotos}
            onRegisterFixedDesk={onRegisterFixedDesk}
          />
        ))}
      </div>
    ) : (
      <p className="empty-state">{t('memberBookings.noAmenities')}</p>
    )}
  </div>
)
