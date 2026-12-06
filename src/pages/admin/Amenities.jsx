import { useState, useRef, useMemo } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../hooks/useInvalidateQueries'
import { useTranslation } from 'react-i18next'
import Layout from '../../components/Layout'
import Modal from '../../components/Modal'
import AmenityPhotoLightbox from '../../components/AmenityPhotoLightbox'
import {
  getAmenities,
  createAmenity,
  updateAmenity,
  deleteAmenity,
  AMENITY_RESERVED,
  DEFAULT_AVAILABILITY,
  getDefaultAvailability,
  DEFAULT_CAPACITY_BY_TYPE
} from '../../services/amenities'
import { showToast } from '../../utils/toast'
import { isPendingFor } from '../../utils/mutationTarget'
import { uploadPendingPhotos, useAmenityPhotos } from './amenities/useAmenityPhotos'
import { getPartners } from '../../services/partners'
import { AmenityCard } from './amenities/AmenityCard'
import { AmenityForm } from './amenities/AmenityForm'
import './Amenities.css'

// Name of the partner a desk is reserved for (amenities.reservedForPartnerId),
// set from the Partners panel on /admin/members.
const useReservedPartnerName = () => {
  const { data: partners = [] } = useQuery({
    queryKey: ['partners'],
    queryFn: getPartners,
    refetchOnWindowFocus: false,
    retry: 1
  })
  const names = useMemo(() => new Map(partners.map(p => [p.id, p.name])), [partners])
  return (amenity) => {
    if (amenity.reservedForPartnerId == null) return null
    return names.get(amenity.reservedForPartnerId) || amenity.reservedForPartnerId
  }
}

const buildAmenityFormPayload = (formData, { availableDays, isCreateMode, photos }) => ({
  name: formData.get('name'),
  type: formData.get('type'),
  capacity: parseInt(formData.get('capacity')) || 1,
  description: formData.get('description'),
  isAvailable: formData.get('isAvailable') === 'true',
  startHour: parseInt(formData.get('startHour')) || DEFAULT_AVAILABILITY.startHour,
  endHour: parseInt(formData.get('endHour')) || DEFAULT_AVAILABILITY.endHour,
  slotDuration: parseInt(formData.get('slotDuration')) || DEFAULT_AVAILABILITY.slotDuration,
  availableDays,
  // In create mode, photos are uploaded after the amenity doc exists.
  photos: isCreateMode ? [] : photos,
})

const AdminAmenities = () => {
  const { t } = useTranslation()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isCreateMode, setIsCreateMode] = useState(true)
  const [selectedAmenity, setSelectedAmenity] = useState(null)
  const [availableDays, setAvailableDays] = useState(DEFAULT_AVAILABILITY.availableDays)
  const [lightboxAmenity, setLightboxAmenity] = useState(null)
  const capacityInputRef = useRef(null)
  const startHourRef = useRef(null)
  const endHourRef = useRef(null)
  const invalidate = useInvalidateQueries()
  const {
    photos,
    setPhotos,
    pendingFiles,
    setPendingFiles,
    uploadingPhotos,
    setUploadingPhotos,
    uploadProgress,
    setUploadProgress,
    fileInputRef,
    handlePhotoUpload,
    handlePhotoDelete
  } = useAmenityPhotos({ isCreateMode, selectedAmenity })

  const handleTypeChange = (e) => {
    const type = e.target.value
    const defaultCap = DEFAULT_CAPACITY_BY_TYPE[type] ?? 1
    if (capacityInputRef.current) {
      capacityInputRef.current.value = defaultCap
    }
    const avail = getDefaultAvailability(type)
    if (startHourRef.current) startHourRef.current.value = avail.startHour
    if (endHourRef.current) endHourRef.current.value = avail.endHour
    setAvailableDays(avail.availableDays)
  }

  const { data: amenities = [], isLoading } = useQuery({
    queryKey: ['amenities'],
    queryFn: getAmenities
  })
  const reservedPartnerName = useReservedPartnerName()

  const createMutation = useMutation({
    mutationFn: async (data) => {
      // First create the amenity to get the ID
      const amenityId = await createAmenity(data)

      // Then upload pending photos if any
      // In create mode, photos array contains only preview URLs (blob: URLs)
      // and pendingFiles contains the corresponding File objects in the same order
      if (pendingFiles.length > 0) {
        setUploadingPhotos(true)
        try {
          const uploadedPhotos = await uploadPendingPhotos(amenityId, pendingFiles, photos)

          // Update the amenity with photo URLs
          if (uploadedPhotos.length > 0) {
            await updateAmenity(amenityId, { photos: uploadedPhotos })
          }
        } catch (error) {
          showToast(t('toast.amenityCreatedWithUploadErrors', { message: error.message }), 'error')
        } finally {
          setUploadingPhotos(false)
        }
      }

      return amenityId
    },
    onSuccess: () => {
      invalidate('amenities')
      setIsModalOpen(false)
      resetForm()
      showToast(t('toast.amenityCreated'), 'success')
    },
    onError: () => {
      showToast(t('toast.amenityCreateFailed'), 'error')
    }
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateAmenity(id, data),
    onSuccess: () => {
      invalidate('amenities')
      setIsModalOpen(false)
      resetForm()
      showToast(t('toast.amenityUpdated'), 'success')
    },
    onError: (error) => {
      showToast(t(error?.message === AMENITY_RESERVED ? 'toast.amenityReserved' : 'toast.amenityUpdateFailed'), 'error')
    }
  })

  const deleteMutation = useMutation({
    mutationFn: deleteAmenity,
    onSuccess: () => {
      invalidate('amenities')
      showToast(t('toast.amenityDeleted'), 'success')
    },
    onError: (error) => {
      showToast(t(error?.message === AMENITY_RESERVED ? 'toast.amenityReserved' : 'toast.amenityDeleteFailed'), 'error')
    }
  })

  const toggleAvailabilityMutation = useMutation({
    mutationFn: ({ id, isAvailable }) => updateAmenity(id, { isAvailable }),
    onSuccess: () => {
      invalidate('amenities')
      showToast(t('toast.amenityAvailabilityUpdated'), 'success')
    }
  })

  const resetForm = () => {
    setSelectedAmenity(null)
    setIsCreateMode(true)
    setAvailableDays(DEFAULT_AVAILABILITY.availableDays)
    setPhotos([])
    setPendingFiles([])
    setUploadingPhotos(false)
    setUploadProgress({})
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const closeModal = () => {
    setIsModalOpen(false)
    resetForm()
  }

  const handleCreate = () => {
    setIsCreateMode(true)
    setSelectedAmenity(null)
    setAvailableDays(DEFAULT_AVAILABILITY.availableDays)
    setPhotos([])
    setPendingFiles([])
    setUploadingPhotos(false)
    setUploadProgress({})
    setIsModalOpen(true)
  }

  const handleEdit = (amenity) => {
    setIsCreateMode(false)
    setSelectedAmenity(amenity)
    setAvailableDays(amenity.availableDays || getDefaultAvailability(amenity.type).availableDays)
    setPhotos(amenity.photos || [])
    setPendingFiles([])
    setUploadingPhotos(false)
    setUploadProgress({})
    setIsModalOpen(true)
  }

  const handleDelete = async (id) => {
    if (isPendingFor(deleteMutation, id)) return
    if (window.confirm('Are you sure you want to delete this amenity?')) {
      // onError shows the toast; the rejection is handled there.
      await deleteMutation.mutateAsync(id).catch(() => {})
    }
  }

  const handleToggleAvailability = (id, currentStatus) => {
    if (isPendingFor(toggleAvailabilityMutation, id)) return
    toggleAvailabilityMutation.mutate({ id, isAvailable: !currentStatus })
  }

  const handleDayToggle = (dayValue) => {
    if (availableDays.includes(dayValue)) {
      setAvailableDays(availableDays.filter(d => d !== dayValue))
    } else {
      setAvailableDays([...availableDays, dayValue].sort())
    }
  }

  const isFormSubmitting = createMutation.isPending || updateMutation.isPending

  const handleSubmit = (e) => {
    e.preventDefault()
    if (uploadingPhotos) {
      showToast(t('toast.photoUploadInProgress'), 'error')
      return
    }
    if (isFormSubmitting) return

    const data = buildAmenityFormPayload(new FormData(e.target), {
      availableDays,
      isCreateMode,
      photos,
    })

    if (isCreateMode) {
      createMutation.mutate(data)
    } else {
      updateMutation.mutate({ id: selectedAmenity.id, data })
    }
  }

  if (isLoading) {
    return (
      <Layout isAdmin>
        <div className="container admin-amenities-page">
          <div className="spinner"></div>
        </div>
      </Layout>
    )
  }

  return (
    <Layout isAdmin>
      <div className="container admin-amenities-page">
        <div className="page-header">
          <h1 className="page-title">{t('adminAmenities.title')}</h1>
          <button className="btn btn-primary" onClick={handleCreate}>
            + {t('adminAmenities.addButton')}
          </button>
        </div>

        <div className="amenities-grid">
          {amenities.map(amenity => (
            <AmenityCard
              key={amenity.id}
              amenity={amenity}
              reservedFor={reservedPartnerName(amenity)}
              t={t}
              onViewPhotos={setLightboxAmenity}
              onToggleAvailability={handleToggleAvailability}
              onEdit={handleEdit}
              onDelete={handleDelete}
              togglePending={isPendingFor(toggleAvailabilityMutation, amenity.id)}
              deletePending={isPendingFor(deleteMutation, amenity.id)}
            />
          ))}
        </div>

        <Modal
          isOpen={isModalOpen}
          onClose={closeModal}
          title={isCreateMode ? t('adminAmenities.modal.createTitle') : t('adminAmenities.modal.editTitle')}
        >
          <AmenityForm
            t={t}
            isCreateMode={isCreateMode}
            selectedAmenity={selectedAmenity}
            availableDays={availableDays}
            onDayToggle={handleDayToggle}
            onTypeChange={handleTypeChange}
            onSubmit={handleSubmit}
            onCancel={closeModal}
            capacityInputRef={capacityInputRef}
            startHourRef={startHourRef}
            endHourRef={endHourRef}
            fileInputRef={fileInputRef}
            photos={photos}
            uploadingPhotos={uploadingPhotos}
            uploadProgress={uploadProgress}
            onPhotoUpload={handlePhotoUpload}
            onPhotoDelete={handlePhotoDelete}
            isSubmitting={isFormSubmitting}
          />
        </Modal>

        <AmenityPhotoLightbox
          isOpen={!!lightboxAmenity}
          onClose={() => setLightboxAmenity(null)}
          photos={lightboxAmenity?.photos || []}
          alt={lightboxAmenity?.name || ''}
        />
      </div>
    </Layout>
  )
}

export default AdminAmenities
