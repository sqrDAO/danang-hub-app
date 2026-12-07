import { getDefaultAvailability, DEFAULT_CAPACITY_BY_TYPE } from '../../../services/amenities'
import { DAYS_OF_WEEK } from './amenityDays'

const AmenityPhotoSection = ({ t, fileInputRef, photos, uploadingPhotos, uploadProgress, onPhotoUpload, onPhotoDelete }) => (
  <div className="form-group">
    <label className="form-label">{t('adminAmenities.form.photos')}</label>
    <div className="photo-upload-section">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        multiple
        onChange={onPhotoUpload}
        className="photo-input"
        disabled={uploadingPhotos}
      />
      <button
        type="button"
        className="btn btn-secondary btn-upload"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploadingPhotos}
      >
        {uploadingPhotos ? t('adminAmenities.form.uploading') : t('adminAmenities.form.uploadButton')}
      </button>
      {uploadingPhotos && Object.keys(uploadProgress).length > 0 && (
        <div className="upload-progress">
          {t('adminAmenities.form.uploading')}
        </div>
      )}
    </div>

    {photos.length > 0 && (
      <div className="photo-preview-grid">
        {photos.map((photoUrl, index) => (
          <div key={index} className="photo-preview-item">
            <img src={photoUrl} alt={t('adminAmenities.form.photoAlt', { index: index + 1 })} loading="lazy" decoding="async" />
            <button
              type="button"
              className="photo-delete-btn"
              onClick={() => onPhotoDelete(photoUrl, index)}
              disabled={uploadingPhotos}
              title={t('adminAmenities.form.deletePhoto')}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    )}
  </div>
)

const AmenityAvailabilitySection = ({ t, selectedAmenity, startHourRef, endHourRef, availableDays, onDayToggle }) => (
  <div className="form-section">
    <h4 className="form-section-title">
      {t('adminAmenities.form.availabilityTitle')}
    </h4>

    <div className="form-row">
      <div className="form-group">
        <label className="form-label">
          {t('adminAmenities.form.openFrom')}
        </label>
        <select
          ref={startHourRef}
          name="startHour"
          className="form-field"
          defaultValue={selectedAmenity?.startHour ?? getDefaultAvailability(selectedAmenity?.type).startHour}
        >
          {Array.from({ length: 24 }, (_, i) => (
            <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label">
          {t('adminAmenities.form.closeAt')}
        </label>
        <select
          ref={endHourRef}
          name="endHour"
          className="form-field"
          defaultValue={selectedAmenity?.endHour ?? getDefaultAvailability(selectedAmenity?.type).endHour}
        >
          {Array.from({ length: 24 }, (_, i) => (
            <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>
          ))}
        </select>
      </div>
    </div>

    <div className="form-group">
      <label className="form-label">
        {t('adminAmenities.form.slotDuration')}
      </label>
      <select
        name="slotDuration"
        className="form-field"
        defaultValue={selectedAmenity?.slotDuration ?? getDefaultAvailability(selectedAmenity?.type).slotDuration}
      >
        <option value="15">{t('adminAmenities.form.slot15')}</option>
        <option value="30">{t('adminAmenities.form.slot30')}</option>
        <option value="60">{t('adminAmenities.form.slot60')}</option>
      </select>
    </div>

    <div className="form-group">
      <label className="form-label">
        {t('adminAmenities.form.availableDays')}
      </label>
      <div className="days-selector">
        {DAYS_OF_WEEK.map(day => (
          <label key={day.value} className={`day-checkbox ${availableDays.includes(day.value) ? 'selected' : ''}`}>
            <input
              type="checkbox"
              checked={availableDays.includes(day.value)}
              onChange={() => onDayToggle(day.value)}
            />
            <span>{day.label.slice(0, 3)}</span>
          </label>
        ))}
      </div>
    </div>
  </div>
)

const getAmenitySubmitLabel = (t, isCreateMode, isBusy) => {
  if (isBusy) return t('common.saving')
  return isCreateMode ? t('common.create') : t('common.save')
}

const AmenityFormActions = ({ t, isCreateMode, isBusy, onCancel }) => (
  <div className="form-actions">
    <button type="submit" className="btn btn-primary" disabled={isBusy}>
      {getAmenitySubmitLabel(t, isCreateMode, isBusy)}
    </button>
    <button
      type="button"
      className="btn btn-secondary"
      onClick={onCancel}
      disabled={isBusy}
    >
      {t('common.cancel')}
    </button>
  </div>
)

export const AmenityForm = ({
  t,
  isCreateMode,
  selectedAmenity,
  availableDays,
  onDayToggle,
  onTypeChange,
  onSubmit,
  onCancel,
  capacityInputRef,
  startHourRef,
  endHourRef,
  fileInputRef,
  photos,
  uploadingPhotos,
  uploadProgress,
  onPhotoUpload,
  onPhotoDelete,
  isSubmitting,
}) => (
  <form onSubmit={onSubmit}>
    <div className="form-group">
      <label className="form-label">{t('adminAmenities.form.name')}</label>
      <input
        type="text"
        name="name"
        className="form-field"
        defaultValue={selectedAmenity?.name || ''}
        required
      />
    </div>
    <div className="form-group">
      <label className="form-label">{t('adminAmenities.form.type')}</label>
      <select name="type" className="form-field" defaultValue={selectedAmenity?.type || ''} onChange={onTypeChange} required>
        <option value="">{t('adminAmenities.form.typePlaceholder')}</option>
        <option value="desk">{t('adminAmenities.form.typeDesk')}</option>
        <option value="meeting-room">{t('adminAmenities.form.typeMeetingRoom')}</option>
        <option value="podcast-room">{t('adminAmenities.form.typePodcastRoom')}</option>
        <option value="event-space">{t('adminAmenities.form.typeEventSpace')}</option>
      </select>
    </div>
    <div className="form-group">
      <label className="form-label">{t('adminAmenities.form.capacity')}</label>
      <input
        ref={capacityInputRef}
        type="number"
        name="capacity"
        className="form-field"
        defaultValue={selectedAmenity?.capacity ?? DEFAULT_CAPACITY_BY_TYPE[selectedAmenity?.type] ?? 1}
        min="1"
        required
      />
      <small className="form-hint">
        {t('adminAmenities.form.capacityHint')}
      </small>
    </div>
    <div className="form-group">
      <label className="form-label">{t('adminAmenities.form.description')}</label>
      <textarea
        name="description"
        className="form-field"
        defaultValue={selectedAmenity?.description || ''}
        rows="3"
      />
    </div>

    <AmenityPhotoSection
      t={t}
      fileInputRef={fileInputRef}
      photos={photos}
      uploadingPhotos={uploadingPhotos}
      uploadProgress={uploadProgress}
      onPhotoUpload={onPhotoUpload}
      onPhotoDelete={onPhotoDelete}
    />

    <AmenityAvailabilitySection
      t={t}
      selectedAmenity={selectedAmenity}
      startHourRef={startHourRef}
      endHourRef={endHourRef}
      availableDays={availableDays}
      onDayToggle={onDayToggle}
    />

    <div className="form-group">
      <label className="form-label">{t('adminAmenities.statusLabel')}</label>
      <select name="isAvailable" className="form-field" defaultValue={selectedAmenity?.isAvailable !== false ? 'true' : 'false'}>
        <option value="true">{t('status.available')}</option>
        <option value="false">{t('status.unavailable')}</option>
      </select>
    </div>

    <AmenityFormActions
      t={t}
      isCreateMode={isCreateMode}
      isBusy={isSubmitting || uploadingPhotos}
      onCancel={onCancel}
    />
  </form>
)
