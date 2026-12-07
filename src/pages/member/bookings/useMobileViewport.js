import { useState, useEffect } from 'react'

// Same breakpoint as the old `innerWidth <= 768` check; matchMedia only fires
// when the viewport crosses it, not on every resize.
const MOBILE_QUERY = '(max-width: 768px)'

const getMobileQuery = () =>
  (typeof window !== 'undefined' && window.matchMedia?.(MOBILE_QUERY)) || null

export const isMobileViewport = () => Boolean(getMobileQuery()?.matches)

export const useMobileViewport = () => {
  const [isMobile, setIsMobile] = useState(isMobileViewport)

  useEffect(() => {
    const mq = getMobileQuery()
    if (!mq) return undefined
    const onChange = () => setIsMobile(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return isMobile
}
