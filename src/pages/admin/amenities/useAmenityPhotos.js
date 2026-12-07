import { useState, useRef } from 'react'
import { useInvalidateQueries } from '../../../hooks/useInvalidateQueries'
import { useTranslation } from 'react-i18next'
import { updateAmenity } from '../../../services/amenities'
import { uploadAmenityPhoto, deleteAmenityPhoto } from '../../../services/storage'
import { showToast } from '../../../utils/toast'

export const uploadPendingPhotos = async (amenityId, pendingFiles, photos) => {
  const uploadedPhotos = []
  // Upload all pending files
  for (let i = 0; i < pendingFiles.length; i++) {
    const file = pendingFiles[i]
    const downloadURL = await uploadAmenityPhoto(amenityId, file)
    uploadedPhotos.push(downloadURL)

    // Revoke the corresponding preview URL
    // In create mode, photos array should only contain preview URLs
    // and they should be in the same order as pendingFiles
    if (i < photos.length) {
      const previewUrl = photos[i]
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }
  return uploadedPhotos
}

export const useAmenityPhotos = ({ isCreateMode, selectedAmenity }) => {
  const { t } = useTranslation()
  const invalidate = useInvalidateQueries()
  const [photos, setPhotos] = useState([])
  const [pendingFiles, setPendingFiles] = useState([]) // Files waiting to be uploaded (create mode)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({})
  const fileInputRef = useRef(null)

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    // In create mode, store files temporarily. In edit mode, upload immediately
    if (isCreateMode) {
      setPendingFiles(prev => [...prev, ...files])
      // Create preview URLs for immediate display
      const previewUrls = files.map(file => URL.createObjectURL(file))
      setPhotos(prev => [...prev, ...previewUrls])
    } else {
      // Edit mode: upload immediately since we have the amenity ID
      setUploadingPhotos(true)
      const newPhotos = [...photos]
      const newProgress = { ...uploadProgress }

      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i]
          const fileId = `${Date.now()}-${i}`
          newProgress[fileId] = 0

          try {
            const downloadURL = await uploadAmenityPhoto(selectedAmenity.id, file, (progress) => {
              setUploadProgress(prev => ({ ...prev, [fileId]: progress }))
            })
            newPhotos.push(downloadURL)
            delete newProgress[fileId]
          } catch (error) {
            showToast(t('toast.photoUploadFailed', { file: file.name, message: error.message }), 'error')
            delete newProgress[fileId]
          }
        }

        setPhotos(newPhotos)
        setUploadProgress(newProgress)
      } catch (error) {
        showToast(t('toast.photoUploadError'), 'error')
      } finally {
        setUploadingPhotos(false)
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handlePhotoDelete = async (photoUrl, index) => {
    if (!window.confirm('Are you sure you want to delete this photo?')) {
      return
    }

    try {
      if (isCreateMode) {
        // In create mode, check if this is a preview URL (starts with blob:)
        const isPreview = photoUrl.startsWith('blob:')

        if (isPreview) {
          // Revoke the object URL
          URL.revokeObjectURL(photoUrl)
          // Remove from both photos and pendingFiles arrays
          const newPhotos = photos.filter((_, i) => i !== index)
          setPhotos(newPhotos)

          // Find the corresponding file index (photos array includes existing + new previews)
          // We need to figure out which pending file corresponds to this preview
          const existingPhotoCount = photos.length - pendingFiles.length
          const pendingFileIndex = index - existingPhotoCount

          if (pendingFileIndex >= 0 && pendingFileIndex < pendingFiles.length) {
            const newPendingFiles = pendingFiles.filter((_, i) => i !== pendingFileIndex)
            setPendingFiles(newPendingFiles)
          }
        } else {
          // It's an existing photo URL, just remove from display
          const newPhotos = photos.filter((_, i) => i !== index)
          setPhotos(newPhotos)
        }
      } else {
        const newPhotos = photos.filter((_, i) => i !== index)
        setPhotos(newPhotos)

        if (selectedAmenity?.id) {
          await updateAmenity(selectedAmenity.id, { photos: newPhotos })
          try {
            await deleteAmenityPhoto(photoUrl)
          } catch (storageError) {
            console.error('Photo removed from amenity but storage delete failed:', storageError)
          }
          invalidate('amenities')
        }
      }
    } catch (error) {
      showToast(t('toast.photoDeleteFailed'), 'error')
      setPhotos(photos)
    }
  }

  return {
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
  }
}
