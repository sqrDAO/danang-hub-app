import test from 'node:test'
import assert from 'node:assert/strict'
import { trackAnchor } from '../src/hooks/useAnchoredPopover.js'

// Without the Popover API (Safari < 17, #326) a fixed popover resolves against
// its filtered ancestor (the login card), which moves with the page. The probe
// reports that box's viewport origin; scrolling moves the anchor and the box
// together.
const setup = () => {
  const view = { scrollY: 0, cardTop: 300, cardLeft: 40 }
  const listeners = new Map()
  const target = {
    addEventListener: (type, listener) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: (type, listener) => listeners.set(type, (listeners.get(type) ?? []).filter(l => l !== listener))
  }
  const probe = {
    style: {},
    getBoundingClientRect: () => ({ top: view.cardTop - view.scrollY, left: view.cardLeft }),
    remove() {}
  }
  const props = new Map()
  const popover = {
    parentNode: { insertBefore() {} },
    style: { setProperty: (name, value) => props.set(name, value) }
  }
  const anchor = {
    isConnected: true,
    getBoundingClientRect: () => {
      const top = view.cardTop + 200 - view.scrollY
      return { top, bottom: top + 48, left: view.cardLeft + 20, right: view.cardLeft + 380, width: 360 }
    }
  }
  const saved = { window: globalThis.window, document: globalThis.document }
  globalThis.window = { ...target, visualViewport: null }
  globalThis.document = { ...target, createElement: () => probe }
  const restore = () => Object.assign(globalThis, saved)
  const fire = type => (listeners.get(type) ?? []).forEach(listener => listener())
  return { view, popover, anchor, props, fire, listeners, restore }
}

test('without the Popover API, the picker stays under its anchor after a scroll or resize', () => {
  const { view, popover, anchor, props, fire, listeners, restore } = setup()
  try {
    const stop = trackAnchor({ current: anchor }, popover)
    // 200px down the card, plus the 48px row
    assert.equal(props.get('--popover-top'), '248px')
    assert.equal(props.get('--popover-left'), '20px')

    view.scrollY = 150
    fire('scroll')
    assert.equal(props.get('--popover-top'), '248px')

    view.cardLeft = 10 // rotation re-centres the card
    fire('resize')
    assert.equal(props.get('--popover-left'), '20px')

    stop()
    assert.equal([...listeners.values()].flat().length, 0)
  } finally {
    restore()
  }
})

test('with the Popover API, placement uses viewport coordinates and no probe', () => {
  const { view, popover, anchor, props, fire, restore } = setup()
  globalThis.document.createElement = () => assert.fail('no probe with the native API')
  popover.showPopover = () => {}
  try {
    trackAnchor({ current: anchor }, popover)
    assert.equal(props.get('--popover-top'), '548px')
    view.scrollY = 100
    fire('scroll')
    assert.equal(props.get('--popover-top'), '448px')
  } finally {
    restore()
  }
})
