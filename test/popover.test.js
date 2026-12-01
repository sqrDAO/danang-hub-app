import test from 'node:test'
import assert from 'node:assert/strict'
import {
  hidePopover,
  installPopoverFallback,
  isPopoverOpen,
  showPopover,
  supportsPopover
} from '../src/utils/popover.js'
import { signInWithWallet } from '../src/utils/walletSignIn.js'

// A minimal DOM for a browser without the Popover API (Safari < 17):
// no showPopover/hidePopover, and `:popover-open` is a selector SyntaxError.
class FakeDocument {
  constructor() {
    this.elements = []
    this.listeners = new Map()
    this.activeElement = null
  }

  create(attrs = {}, parent = null) {
    const el = new FakeElement(this, attrs, parent)
    this.elements.push(el)
    return el
  }

  getElementById(id) {
    return this.elements.find(el => el.id === id) ?? null
  }

  querySelectorAll(selector) {
    assert.equal(selector, '[popover][data-popover-open]')
    return this.elements.filter(el => el.hasAttribute('popover') && el.hasAttribute('data-popover-open'))
  }

  addEventListener(type, listener, capture = false) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), { listener, capture }])
  }

  removeEventListener(type, listener, capture = false) {
    this.listeners.set(type, (this.listeners.get(type) ?? [])
      .filter(l => l.listener !== listener || l.capture !== capture))
  }

  listenerCount() {
    return [...this.listeners.values()].reduce((sum, list) => sum + list.length, 0)
  }

  // Dispatch as document sees it: its capture listeners, then `ancestor`
  // (React's root handler, which may preventDefault or stopPropagation),
  // then its bubble listeners unless propagation stopped.
  fire(type, target, { key, ancestor } = {}) {
    const event = {
      type, target, key, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true },
      stopPropagation() { this.stopped = true }
    }
    const run = capture => (this.listeners.get(type) ?? [])
      .filter(l => l.capture === capture)
      .forEach(l => l.listener(event))
    run(true)
    ancestor?.(event)
    if (!event.stopped) run(false)
  }
}

class FakeElement extends EventTarget {
  constructor(doc, attrs, parent) {
    super()
    this.ownerDocument = doc
    this.parent = parent
    this.attrs = new Map(Object.entries(attrs))
    this.isConnected = true
  }

  get id() { return this.attrs.get('id') ?? '' }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null }
  hasAttribute(name) { return this.attrs.has(name) }
  toggleAttribute(name, force) {
    if (force) this.attrs.set(name, '')
    else this.attrs.delete(name)
  }

  contains(node) {
    for (let el = node; el; el = el.parent) if (el === this) return true
    return false
  }

  closest(selector) {
    assert.equal(selector, '[popovertarget]')
    for (let el = this; el; el = el.parent) if (el.hasAttribute('popovertarget')) return el
    return null
  }

  matches(selector) {
    if (selector.includes(':popover-open')) throw new SyntaxError(`'${selector}' is not a valid selector`)
    return false
  }

  focus() { this.ownerDocument.activeElement = this }
}

// A tap or click as the pointer events reach document, before click
const press = (doc, target) => {
  doc.fire('pointerdown', target)
  doc.fire('pointerup', target)
}

// The fallback toggles after the click's dispatch, in the next task
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0))
const click = async (doc, target, init) => {
  doc.fire('click', target, init)
  await nextTask()
}

// Mirrors useAnchoredPopover: React state follows the toggle event.
const trackOpen = (popover) => {
  const state = { open: false, events: [] }
  popover.addEventListener('beforetoggle', event => state.events.push(`before:${event.newState}`))
  popover.addEventListener('toggle', event => {
    state.events.push(`toggle:${event.newState}`)
    state.open = event.newState === 'open'
  })
  return state
}

// Header: avatar button + user menu, and the notification bell + panel.
const setupHeader = () => {
  const doc = new FakeDocument()
  const page = doc.create()
  const menuButton = doc.create({ popovertarget: 'menu' }, page)
  const avatar = doc.create({}, menuButton)
  const menu = doc.create({ id: 'menu', popover: 'auto' }, page)
  const menuItem = doc.create({}, menu)
  const bellButton = doc.create({ popovertarget: 'bell' }, page)
  const bell = doc.create({ id: 'bell', popover: 'auto' }, page)
  const uninstall = installPopoverFallback(doc, false)
  return { doc, page, menuButton, avatar, menu, menuItem, bellButton, bell, uninstall }
}

const withHTMLElement = (proto, fn) => {
  const had = Object.hasOwn(globalThis, 'HTMLElement')
  const previous = globalThis.HTMLElement
  globalThis.HTMLElement = function HTMLElement() {}
  globalThis.HTMLElement.prototype = proto
  try {
    return fn()
  } finally {
    if (had) globalThis.HTMLElement = previous
    else delete globalThis.HTMLElement
  }
}

test('without the Popover API, the guarded helpers never run :popover-open', () => {
  const el = new FakeDocument().create({ popover: 'auto' })
  assert.throws(() => el.matches(':popover-open'), SyntaxError)
  assert.equal(el.showPopover, undefined)
  assert.doesNotThrow(() => hidePopover(el))
  assert.equal(isPopoverOpen(el), false)
  assert.doesNotThrow(() => hidePopover(null))
})

test('supportsPopover follows HTMLElement.prototype.showPopover', () => {
  assert.equal(withHTMLElement({}, supportsPopover), false)
  assert.equal(withHTMLElement({ showPopover() {} }, supportsPopover), true)
})

test('fallback show/hide flips the attribute and fires beforetoggle then toggle', () => {
  const el = new FakeDocument().create({ popover: 'auto' })
  const state = trackOpen(el)
  showPopover(el)
  assert.equal(isPopoverOpen(el), true)
  assert.equal(state.open, true)
  showPopover(el)
  hidePopover(el)
  assert.equal(isPopoverOpen(el), false)
  assert.deepEqual(state.events, ['before:open', 'toggle:open', 'before:closed', 'toggle:closed'])
})

test('wallet sign-in reaches connect() without the Popover API, open picker or not', async () => {
  const doc = new FakeDocument()
  const evmPicker = doc.create({ popover: 'auto' })
  const solanaPicker = doc.create({ popover: 'auto' })
  showPopover(evmPicker)
  const calls = []
  await signInWithWallet({
    closePickers: () => [evmPicker, solanaPicker].forEach(hidePopover),
    connect: async () => calls.push('connect'),
    setSubmitting: value => calls.push(`submitting:${value}`),
    setWalletError: value => calls.push(`error:${value}`),
    errorMessage: () => 'failed'
  })
  assert.deepEqual(calls, ['submitting:true', 'error:', 'connect', 'submitting:false'])
  assert.equal(isPopoverOpen(evmPicker), false)
})

test('wallet sign-in still reports a failed connect()', async () => {
  const errors = []
  await signInWithWallet({
    closePickers: () => [null, null].forEach(hidePopover),
    connect: async () => { throw Object.assign(new Error('nope'), { code: 4001 }) },
    setSubmitting: () => {},
    setWalletError: value => errors.push(value),
    errorMessage: error => `code ${error.code}`
  })
  assert.deepEqual(errors, ['', 'code 4001'])
})

test('header menu opens from its popovertarget button and closes on a second click', async () => {
  const { doc, menu, avatar, uninstall } = setupHeader()
  const state = trackOpen(menu)
  press(doc, avatar)
  await click(doc, avatar)
  assert.equal(state.open, true)
  press(doc, avatar)
  await click(doc, avatar)
  assert.equal(state.open, false)
  uninstall()
  assert.equal(doc.listenerCount(), 0)
})

test('notification bell opens, and opening it closes the user menu', async () => {
  const { doc, menu, bell, menuButton, bellButton } = setupHeader()
  const menuState = trackOpen(menu)
  const bellState = trackOpen(bell)
  await click(doc, menuButton)
  await click(doc, bellButton) // keyboard activation: no pointerdown
  assert.equal(bellState.open, true)
  assert.equal(menuState.open, false)
  await click(doc, bellButton)
  assert.equal(bellState.open, false)
})

test('a click inside the menu keeps it open; outside or Esc closes it', async () => {
  const { doc, page, menu, menuButton, menuItem } = setupHeader()
  await click(doc, menuButton)
  press(doc, menuItem)
  assert.equal(isPopoverOpen(menu), true)
  press(doc, page)
  assert.equal(isPopoverOpen(menu), false)
  await click(doc, menuButton)
  doc.fire('keydown', page, { key: 'Enter' })
  assert.equal(isPopoverOpen(menu), true)
  doc.fire('keydown', page, { key: 'Escape' })
  assert.equal(isPopoverOpen(menu), false)
})

test('a scroll that starts outside (pointercancel) keeps the menu open', async () => {
  const { doc, page, menu, menuButton } = setupHeader()
  await click(doc, menuButton)
  doc.fire('pointerdown', page)
  doc.fire('pointercancel', page)
  doc.fire('pointerup', page)
  assert.equal(isPopoverOpen(menu), true)
})

test('light dismiss leaves focus where it is, as natively', async () => {
  const { doc, page, menu, menuButton, menuItem } = setupHeader()
  await click(doc, menuButton)
  menuItem.focus()
  press(doc, page)
  assert.equal(isPopoverOpen(menu), false)
  assert.equal(doc.activeElement, menuItem)
})

test('closing returns focus to the invoker only when focus was inside', async () => {
  const { doc, page, menu, menuButton, menuItem } = setupHeader()
  await click(doc, menuButton)
  menuItem.focus()
  doc.fire('keydown', page, { key: 'Escape' })
  assert.equal(doc.activeElement, menuButton)
  await click(doc, menuButton)
  page.focus()
  hidePopover(menu)
  assert.equal(doc.activeElement, page)
})

test('a click prevented by a later handler (Login wallet button) does not toggle its picker', async () => {
  const doc = new FakeDocument()
  const button = doc.create({ popovertarget: 'evm' })
  const picker = doc.create({ id: 'evm', popover: 'auto' })
  installPopoverFallback(doc, false)
  // React's root handler runs after the fallback's capture listener
  await click(doc, button, { ancestor: event => event.preventDefault() })
  assert.equal(isPopoverOpen(picker), false)
  // the handler opens it after discovery; a pointerdown on its button keeps it
  showPopover(picker, button)
  press(doc, button)
  assert.equal(isPopoverOpen(picker), true)
})

test('an ancestor that stops the click does not break popovertarget', async () => {
  const { doc, menu, menuButton, uninstall } = setupHeader()
  await click(doc, menuButton, { ancestor: event => event.stopPropagation() })
  assert.equal(isPopoverOpen(menu), true)
  uninstall()
  assert.equal(doc.listenerCount(), 0)
})

test('uninstalling cancels a toggle still waiting for its click to finish', async () => {
  const { doc, menu, menuButton, uninstall } = setupHeader()
  doc.fire('click', menuButton)
  uninstall()
  await nextTask()
  assert.equal(isPopoverOpen(menu), false)
})

test('manual popovers are left alone by light dismiss and Esc', () => {
  const doc = new FakeDocument()
  const toast = doc.create({ popover: 'manual' })
  installPopoverFallback(doc, false)
  showPopover(toast)
  press(doc, doc.create())
  doc.fire('keydown', doc.create(), { key: 'Escape' })
  assert.equal(isPopoverOpen(toast), true)
})

test('with the Popover API, the helpers use the native methods and no fallback installs', () => {
  const calls = []
  let open = false
  const native = {
    isConnected: true,
    showPopover: options => { calls.push(['show', options]); open = true },
    hidePopover: () => { calls.push(['hide']); open = false },
    matches: selector => selector === ':popover-open' && open,
    hasAttribute: () => false
  }
  const source = {}
  showPopover(native, source)
  showPopover(native, source)
  assert.equal(isPopoverOpen(native), true)
  hidePopover(native)
  hidePopover(native)
  assert.deepEqual(calls, [['show', { source }], ['hide']])

  const doc = new FakeDocument()
  const uninstall = withHTMLElement({ showPopover() {} }, () => installPopoverFallback(doc))
  assert.equal(doc.listenerCount(), 0)
  uninstall()
})
