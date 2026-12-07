import { useState, useEffect, useRef } from 'react'
import { eventCreatePath, isEventSpaceAmenity, resolveBookingDeepLink } from '../../../utils/bookingDeepLink'
import { isMobileViewport } from './useMobileViewport'

export const useBookingForm = (amenities, searchParams, setSearchParams, navigate) => {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedAmenity, setSelectedAmenity] = useState(null)
  const [bookingStep, setBookingStep] = useState(1) // 1: calendar, 2: confirm, 3: recurring
  const [selectedStartTime, setSelectedStartTime] = useState(null)
  const [selectedEndTime, setSelectedEndTime] = useState(null)
  const [selectedBookingDate, setSelectedBookingDate] = useState(null)
  const [mobileCalendarStage, setMobileCalendarStage] = useState(() =>
    isMobileViewport() ? 'date' : 'time'
  )
  const [recurrence, setRecurrence] = useState(null)
  const [conflictError, setConflictError] = useState(null)
  const [isCheckingConflict, setIsCheckingConflict] = useState(false)
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false)
  const isSubmittingRef = useRef(false)

  // Check for amenityId in URL params and auto-open booking modal
  useEffect(() => {
    const amenityId = searchParams.get('amenityId')
    const deepLink = resolveBookingDeepLink(amenities, amenityId)
    if (!deepLink || isModalOpen) return

    if (deepLink.redirectTo) {
      navigate(deepLink.redirectTo, { replace: true })
      return
    }

    const { amenity } = deepLink
    setSelectedAmenity(amenity)
    setIsModalOpen(true)
    setBookingStep(1)
    setSelectedBookingDate(null)
    setMobileCalendarStage(isMobileViewport() ? 'date' : 'time')
    if (amenityId) {
      const newParams = new URLSearchParams(searchParams)
      newParams.delete('amenityId')
      setSearchParams(newParams, { replace: true })
    }
  }, [amenities, searchParams, isModalOpen, setSearchParams, navigate])

  const resetBookingForm = () => {
    setIsModalOpen(false)
    setSelectedAmenity(null)
    setBookingStep(1)
    setSelectedStartTime(null)
    setSelectedEndTime(null)
    setSelectedBookingDate(null)
    setMobileCalendarStage(isMobileViewport() ? 'date' : 'time')
    setRecurrence(null)
    setConflictError(null)
  }

  const openForAmenity = (amenity) => {
    // The grid hides event spaces; this guards any other caller too.
    if (isEventSpaceAmenity(amenity)) {
      navigate(eventCreatePath(amenity))
      return
    }
    setSelectedAmenity(amenity)
    setSelectedStartTime(null)
    setSelectedEndTime(null)
    setSelectedBookingDate(null)
    setMobileCalendarStage(isMobileViewport() ? 'date' : 'time')
    setRecurrence(null)
    setConflictError(null)
    setIsModalOpen(true)
    setBookingStep(1)
  }

  return {
    isModalOpen,
    selectedAmenity,
    bookingStep,
    setBookingStep,
    selectedStartTime,
    setSelectedStartTime,
    selectedEndTime,
    setSelectedEndTime,
    selectedBookingDate,
    setSelectedBookingDate,
    mobileCalendarStage,
    setMobileCalendarStage,
    recurrence,
    setRecurrence,
    conflictError,
    setConflictError,
    isCheckingConflict,
    setIsCheckingConflict,
    isSubmittingBooking,
    setIsSubmittingBooking,
    isSubmittingRef,
    resetBookingForm,
    openForAmenity,
  }
}

export const useFixedDeskForm = () => {
  const [fdModalOpen, setFdModalOpen] = useState(false)
  const [fdStep, setFdStep] = useState(1)
  const [fdAmenity, setFdAmenity] = useState(null)
  const [fdPeriod, setFdPeriod] = useState('weekly')
  const [fdStartDate, setFdStartDate] = useState('')

  const resetFdForm = () => {
    setFdModalOpen(false)
    setFdStep(1)
    setFdAmenity(null)
    setFdPeriod('weekly')
    setFdStartDate('')
  }

  const openForAmenity = (amenity) => {
    setFdAmenity(amenity)
    setFdPeriod('weekly')
    setFdStartDate('')
    setFdStep(1)
    setFdModalOpen(true)
  }

  return {
    fdModalOpen,
    fdStep,
    setFdStep,
    fdAmenity,
    setFdAmenity,
    fdPeriod,
    setFdPeriod,
    fdStartDate,
    setFdStartDate,
    resetFdForm,
    openForAmenity,
  }
}
