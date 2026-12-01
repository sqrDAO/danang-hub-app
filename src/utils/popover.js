// Popover API: Chrome 114, Firefox 125, Safari 17. The app supports iOS
// Safari 16.4, where `popover` is an inert attribute and `:popover-open` is a
// selector syntax error (#326). These helpers use the native API when the
// element has it. Otherwise they keep the open state in a data attribute and
// fire the same beforetoggle/toggle events, so useAnchoredPopover works
// unchanged, and installPopoverFallback adds popovertarget, light dismiss and
// Esc. globals.css shows and hides fallback popovers from the attribute.

export const FALLBACK_OPEN_ATTR = 'data-popover-open'

const hasNativePopover = (el) => typeof el?.showPopover === 'function'

export const supportsPopover = () =>
  typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function'

export const isPopoverOpen = (el) => {
  if (!el) return false
  if (!hasNativePopover(el)) return el.hasAttribute(FALLBACK_OPEN_ATTR)
  try {
    return el.matches(':popover-open')
  } catch {
    return false
  }
}

// popover="" and popover="auto" are auto; only auto popovers light dismiss
const isAuto = (el) => el.getAttribute('popover') !== 'manual'

const openFallbackPopovers = (doc) =>
  [...doc.querySelectorAll(`[popover][${FALLBACK_OPEN_ATTR}]`)].filter(isAuto)

const dispatchToggle = (el, type, newState) => {
  const event = new Event(type)
  Object.assign(event, { oldState: newState === 'open' ? 'closed' : 'open', newState })
  el.dispatchEvent(event)
}

// The element that opened a fallback popover gets focus back when it closes
// with focus inside, as a native popovertarget invoker does (except on light
// dismiss, which natively leaves focus alone).
const invokers = new WeakMap()

const setFallbackOpen = (el, open, restoreFocus = true) => {
  const state = open ? 'open' : 'closed'
  dispatchToggle(el, 'beforetoggle', state)
  const hadFocus = el.contains(el.ownerDocument.activeElement)
  el.toggleAttribute(FALLBACK_OPEN_ATTR, open)
  dispatchToggle(el, 'toggle', state)
  const invoker = invokers.get(el)
  if (!open && restoreFocus && hadFocus && invoker?.isConnected) invoker.focus()
}

export const hidePopover = (el) => {
  if (!el?.isConnected || !isPopoverOpen(el)) return
  if (hasNativePopover(el)) el.hidePopover()
  else setFallbackOpen(el, false)
}

// `source` (where supported) returns focus to the opener when it closes.
export const showPopover = (el, source) => {
  if (!el?.isConnected || isPopoverOpen(el)) return
  if (hasNativePopover(el)) {
    el.showPopover({ source })
    return
  }
  // one auto popover open at a time, as natively
  if (isAuto(el)) openFallbackPopovers(el.ownerDocument).forEach(other => other !== el && hidePopover(other))
  if (source) invokers.set(el, source)
  setFallbackOpen(el, true)
}

const invokerOf = (node) => node?.closest?.('[popovertarget]') ?? null

// Native light dismiss notes the pointerdown target and closes on pointerup,
// not click (on iOS a tap on a non-clickable area never dispatches a click to
// document); a pan ends in pointercancel instead, so scrolling keeps it open.
const lightDismiss = (doc, target) => {
  const invoker = invokerOf(target)
  openFallbackPopovers(doc)
    .filter(el => !el.contains(target) && invoker?.getAttribute('popovertarget') !== el.id)
    .forEach(el => setFallbackOpen(el, false, false))
}

// Native popovertarget acts after the click's dispatch, when every handler
// has run, and ignores stopPropagation(). The fallback listens in capture, so
// an ancestor that stops the click can't hide it, and acts in the next task,
// so a handler that calls preventDefault() (Login's wallet buttons open their
// picker after discovery) cancels the toggle. Not a microtask: on a real click
// those run between listeners, before React's root handler.
const invoke = (doc, event) => {
  const invoker = invokerOf(event.target)
  const target = invoker && doc.getElementById(invoker.getAttribute('popovertarget'))
  if (!target || event.defaultPrevented) return
  if (isPopoverOpen(target)) hidePopover(target)
  else showPopover(target, invoker)
}

const closeOnEscape = (doc, event) => {
  if (event.key === 'Escape') openFallbackPopovers(doc).forEach(hidePopover)
}

// Returns a cleanup; does nothing where the Popover API exists. All listeners
// are in capture so a stopPropagation() elsewhere can't break the fallback.
export const installPopoverFallback = (doc = globalThis.document, supported = supportsPopover()) => {
  if (!doc || supported) return () => {}
  let downTarget = null
  const pending = new Set()
  const afterDispatch = (event) => {
    const timer = setTimeout(() => {
      pending.delete(timer)
      invoke(doc, event)
    }, 0)
    pending.add(timer)
  }
  const listeners = [
    ['pointerdown', event => { downTarget = event.target }],
    ['pointerup', () => {
      if (downTarget) lightDismiss(doc, downTarget)
      downTarget = null
    }],
    ['pointercancel', () => { downTarget = null }],
    ['click', afterDispatch],
    ['keydown', event => closeOnEscape(doc, event)]
  ]
  listeners.forEach(([type, listener]) => doc.addEventListener(type, listener, true))
  return () => {
    listeners.forEach(([type, listener]) => doc.removeEventListener(type, listener, true))
    pending.forEach(clearTimeout)
  }
}
