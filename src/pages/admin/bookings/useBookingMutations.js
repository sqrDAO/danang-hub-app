import { useMutation } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../../hooks/useInvalidateQueries'
import { updateBooking, deleteBooking, checkIn, checkOut } from '../../../services/bookings'

export const useBookingMutations = () => {
  const invalidate = useInvalidateQueries()

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateBooking(id, data),
    onSuccess: () => {
      invalidate('bookings', 'memberStats')
    }
  })

  const deleteMutation = useMutation({
    mutationFn: deleteBooking,
    onSuccess: () => {
      invalidate('bookings', 'memberStats')
    }
  })

  const checkInMutation = useMutation({
    mutationFn: checkIn,
    onSuccess: () => {
      invalidate('bookings', 'memberStats')
    }
  })

  const checkOutMutation = useMutation({
    mutationFn: checkOut,
    onSuccess: () => {
      invalidate('bookings', 'memberStats')
    }
  })

  return { updateMutation, deleteMutation, checkInMutation, checkOutMutation }
}
