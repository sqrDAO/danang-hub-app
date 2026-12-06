import { Link } from 'react-router-dom'
import { CardSkeleton } from '../../../components/LoadingSkeleton'
import { MONTHLY_DESK_HOURS } from '../../../utils/monthlyHours'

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

const DeskHoursUsed = ({ hours, t }) => (
  hours === null ? null : (
    <p className="section-description desk-hours-used">
      {t('monthlyHours.used', { used: Math.round(hours * 10) / 10, limit: MONTHLY_DESK_HOURS })}
    </p>
  )
)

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
      <DeskHoursUsed hours={deskHoursUsed} t={t} />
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
