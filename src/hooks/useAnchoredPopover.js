import { useEffect, useState } from 'react'

// Without the Popover API (Safari < 17, #326) the panel is not in the top
// layer, so `position: fixed` resolves against its nearest filtered or
// transformed ancestor (the header, the login card). A fixed probe beside it
// measures that box's viewport origin.
const fixedOrigin = (popover) => {
  if (typeof popover.showPopover === 'function' || !popover.parentNode) return { top: 0, left: 0 }
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden'
  popover.parentNode.insertBefore(probe, popover)
  const { top, left } = probe.getBoundingClientRect()
  probe.remove()
  return { top, left }
}

// A top-layer popover ignores its DOM containing block, so it is placed from
// the anchor's viewport rect. CSS reads these properties and keeps its own
// offsets and breakpoints (the notification panel pins itself on phones).
const placeFromAnchor = (anchor, popover, origin = fixedOrigin(popover)) => {
  if (!anchor?.isConnected) return
  const rect = anchor.getBoundingClientRect()
  popover.style.setProperty('--popover-top', `${rect.bottom - origin.top}px`)
  popover.style.setProperty('--popover-left', `${rect.left - origin.left}px`)
  // an x coordinate, not a `right` inset: the root's scrollbar gutter makes
  // the viewport width ambiguous, so right-aligned panels use translate
  popover.style.setProperty('--popover-anchor-right', `${rect.right - origin.left}px`)
  popover.style.setProperty('--popover-width', `${rect.width}px`)
}

const followAnchor = (place) => {
  const targets = [[window, 'resize'], [document, 'scroll', true], [window.visualViewport, 'resize']]
  targets.forEach(([target, name, capture]) => target?.addEventListener(name, place, capture))
  return () => targets.forEach(([target, name, capture]) => target?.removeEventListener(name, place, capture))
}

// Mirrors a `popover` element's native open state into React (light dismiss
// and Esc close it without React) and keeps it under its anchor while open.
const useAnchoredPopover = (anchorRef, popoverRef) => {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    // Listened for on document, in capture since toggle events don't bubble:
    // the popover may mount after this hook (Login renders its pickers in a
    // child), and a listener on the element would then never attach.
    // beforetoggle runs before the first open frame, so it never paints misplaced
    const handleBeforeToggle = (event) => {
      if (event.target === popoverRef.current && event.newState === 'open') {
        placeFromAnchor(anchorRef.current, event.target)
      }
    }
    const handleToggle = (event) => {
      if (event.target === popoverRef.current) setIsOpen(event.newState === 'open')
    }
    document.addEventListener('beforetoggle', handleBeforeToggle, true)
    document.addEventListener('toggle', handleToggle, true)
    return () => {
      document.removeEventListener('beforetoggle', handleBeforeToggle, true)
      document.removeEventListener('toggle', handleToggle, true)
    }
  }, [anchorRef, popoverRef])

  useEffect(() => {
    const popover = popoverRef.current
    if (!isOpen || !popover) return undefined
    // measured once per open: the probe is a DOM write, too costly per scroll
    const origin = fixedOrigin(popover)
    const place = () => placeFromAnchor(anchorRef.current, popover, origin)
    place()
    return followAnchor(place)
  }, [isOpen, anchorRef, popoverRef])

  return isOpen
}

export default useAnchoredPopover
