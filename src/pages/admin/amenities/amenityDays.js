export const DAYS_OF_WEEK = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' }
]

export const formatAvailableDays = (days, t) => {
  if (!days || days.length === 0) return t('adminAmenities.daysNone')
  if (days.length === 7) return t('adminAmenities.daysEveryDay')
  if (JSON.stringify(days.toSorted()) === JSON.stringify([1, 2, 3, 4, 5])) return t('adminAmenities.daysMonFri')
  return days.map(d => DAYS_OF_WEEK.find(day => day.value === d)?.label.slice(0, 3)).join(', ')
}
