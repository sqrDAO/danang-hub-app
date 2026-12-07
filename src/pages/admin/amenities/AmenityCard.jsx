import { DEFAULT_AVAILABILITY } from '../../../services/amenities'
import { formatAvailableDays } from './amenityDays'

const AmenityCardPhoto = ({ amenity, t, onView }) => {
  if (!amenity.photos || amenity.photos.length === 0) return null
  return (
    <button
      type="button"
      className="amenity-photo-preview amenity-photo-clickable"
      onClick={() => onView(amenity)}
      aria-label={`View photos of ${amenity.name}`}
    >
      <img src={amenity.photos[0]} alt={amenity.name} loading="lazy" decoding="async" />
      {amenity.photos.length > 1 && (
        <span className="photo-count-badge">{t('adminAmenities.photos', { count: amenity.photos.length })}</span>
      )}
    </button>
  )
}

const AmenityCardInfo = ({ amenity, reservedFor, t }) => (
  <div className="amenity-info">
    {reservedFor && (
      <p className="amenity-reserved">{t('adminAmenities.reservedFor', { name: reservedFor })}</p>
    )}
    <p className="amenity-type">{t('adminAmenities.type', { type: amenity.type || t('common.na') })}</p>
    <p className="amenity-capacity">{t('adminAmenities.capacity', { count: amenity.capacity ?? t('common.na') })}</p>
    <p className="amenity-hours">
      {t('adminAmenities.hours', {
        start: amenity.startHour ?? DEFAULT_AVAILABILITY.startHour,
        end: amenity.endHour ?? DEFAULT_AVAILABILITY.endHour
      })}
    </p>
    <p className="amenity-days">
      {t('adminAmenities.days', { days: formatAvailableDays(amenity.availableDays || DEFAULT_AVAILABILITY.availableDays, t) })}
    </p>
    <p className="amenity-slot">
      {t('adminAmenities.slot', { duration: amenity.slotDuration ?? DEFAULT_AVAILABILITY.slotDuration })}
    </p>
    {amenity.description && (
      <p className="amenity-description">{amenity.description}</p>
    )}
  </div>
)

const AmenityCardActions = ({
  amenity,
  t,
  onToggle,
  onEdit,
  onDelete,
  togglePending,
  deletePending,
}) => (
  <div className="amenity-actions">
    <button
      className={`btn ${amenity.isAvailable !== false ? 'btn-secondary' : 'btn-primary'}`}
      onClick={() => onToggle(amenity.id, amenity.isAvailable !== false)}
      disabled={togglePending}
    >
      {amenity.isAvailable !== false ? t('adminAmenities.markUnavailable') : t('adminAmenities.markAvailable')}
    </button>
    <button
      className="btn btn-secondary"
      onClick={() => onEdit(amenity)}
    >
      {t('common.edit')}
    </button>
    <button
      className="btn btn-danger"
      onClick={() => onDelete(amenity.id)}
      disabled={deletePending}
    >
      {t('common.delete')}
    </button>
  </div>
)

export const AmenityCard = ({
  amenity,
  reservedFor,
  t,
  onViewPhotos,
  onToggleAvailability,
  onEdit,
  onDelete,
  togglePending,
  deletePending,
}) => (
  <div className="amenity-card glass">
    <AmenityCardPhoto amenity={amenity} t={t} onView={onViewPhotos} />
    <div className="amenity-header">
      <h3 className="amenity-name">{amenity.name}</h3>
      <span className={`availability-badge ${amenity.isAvailable !== false ? 'available' : 'unavailable'}`}>
        {amenity.isAvailable !== false ? t('status.available') : t('status.unavailable')}
      </span>
    </div>
    <AmenityCardInfo amenity={amenity} reservedFor={reservedFor} t={t} />
    <AmenityCardActions
      amenity={amenity}
      t={t}
      onToggle={onToggleAvailability}
      onEdit={onEdit}
      onDelete={onDelete}
      togglePending={togglePending}
      deletePending={deletePending}
    />
  </div>
)
