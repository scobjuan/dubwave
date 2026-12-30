import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FocusOrder } from '@/overlay/focus-order'

import { makeVideo } from './support/media'

const at = (width: number, height: number) => (): DOMRect =>
  new DOMRect(0, 0, width, height)

describe('FocusOrder', () => {
  let order: FocusOrder
  let host: HTMLElement
  let first: HTMLButtonElement
  let second: HTMLButtonElement
  let home: HTMLButtonElement
  let play: HTMLButtonElement
  let mute: HTMLButtonElement
  let after: HTMLButtonElement
  let fullscreen: Element | null

  const button = (parent: Element | ShadowRoot): HTMLButtonElement => {
    const element = document.createElement('button')
    parent.append(element)
    return element
  }

  /** The element with the focus, also inside the layer. */
  const focused = (): Element | null =>
    document.activeElement === host
      ? (host.shadowRoot?.activeElement ?? null)
      : document.activeElement

  /** Presses Tab: `to` is where the browser would go unless the press is taken. */
  const tab = (to: HTMLElement, init: KeyboardEventInit = {}): boolean => {
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      composed: true,
      cancelable: true,
      ...init
    })
    const isFree = (focused() ?? document.body).dispatchEvent(event)
    if (isFree) to.focus()
    vi.runAllTimers()
    return isFree
  }
  const back = { shiftKey: true }

  beforeEach(() => {
    vi.useFakeTimers()
    fullscreen = null
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreen
    })
    document.body.getBoundingClientRect = at(1300, 5000)
    home = button(document.body)
    const player = document.createElement('div')
    player.getBoundingClientRect = at(640, 400)
    document.body.append(player)
    const { video } = makeVideo(document, [], { width: 640, height: 360 })
    player.append(video)
    play = button(player)
    mute = button(player)
    after = button(document.body)
    host = document.createElement('div')
    host.dataset.dubwave = ''
    document.body.append(host)
    const root = document.createElement('div')
    host.attachShadow({ mode: 'open' }).append(root)
    first = button(root)
    second = button(root)
    second.hidden = true
    order = new FocusOrder({ video, host, root })
  })

  afterEach(() => {
    order.destroy()
    vi.useRealTimers()
    Reflect.deleteProperty(document.body, 'getBoundingClientRect')
    document.body.replaceChildren()
  })

  it('comes before the controls of the player in both directions', () => {
    home.focus()
    tab(play)
    expect(focused()).toBe(first)
    tab(after)
    expect(focused()).toBe(play)
    tab(mute)
    expect(focused()).toBe(mute)
    tab(play, back)
    tab(home, back)
    expect(focused()).toBe(first)
    tab(after, back)
    expect(focused()).toBe(home)
  })

  it('goes through every visible control before it leaves', () => {
    second.hidden = false
    home.focus()
    tab(play)
    expect(tab(second)).toBe(true)
    expect(focused()).toBe(second)
    tab(after)
    expect(focused()).toBe(play)
    tab(home, back)
    expect(focused()).toBe(second)
  })

  it('has its turn again each time the focus enters the player', () => {
    home.focus()
    tab(play)
    tab(after)
    tab(mute)
    tab(after)
    expect(focused()).toBe(after)
    home.focus()
    tab(play)
    expect(focused()).toBe(first)
  })

  it('comes next after a click on the player, and after the page takes the focus', () => {
    window.dispatchEvent(new Event('pointerdown'))
    play.focus()
    expect(focused()).toBe(play)
    tab(mute)
    expect(focused()).toBe(first)
    play.focus()
    tab(mute)
    expect(focused()).toBe(first)
  })

  it('comes first in fullscreen, wherever the focus lands', () => {
    home.focus()
    tab(play)
    tab(after)
    fullscreen = document.documentElement
    document.dispatchEvent(new Event('fullscreenchange'))
    tab(after)
    expect(focused()).toBe(first)
    tab(home)
    expect(focused()).toBe(after)
    tab(home, back)
    expect(focused()).toBe(first)
  })

  it('stays out of the way of scripts, other keys and hidden layers', () => {
    play.focus()
    expect(focused()).toBe(play)
    home.focus()
    tab(play, { key: 'j' })
    expect(focused()).toBe(play)
    home.focus()
    tab(play, { ctrlKey: true })
    expect(focused()).toBe(play)
    home.focus()
    host.style.display = 'none'
    tab(play)
    expect(focused()).toBe(play)
  })

  it('leaves only on Tab, also when Shift comes right after another Tab press', () => {
    const press = (key: string): boolean =>
      (focused() ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          bubbles: true,
          composed: true,
          cancelable: true
        })
      )
    home.focus()
    // No timers run: the next key comes before the page had time for them.
    press('Tab')
    play.focus()
    expect(focused()).toBe(first)
    expect(press('Shift')).toBe(true)
    expect(focused()).toBe(first)
  })

  it('does not take a click right after a Tab press for that press', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    window.dispatchEvent(new Event('pointerdown'))
    play.focus()
    expect(focused()).toBe(play)
  })

  it('leaves the choice to the browser at the end of the page or when the control is gone', () => {
    after.focus()
    tab(first)
    expect(focused()).toBe(first)
    expect(tab(home)).toBe(true)
    tab(play)
    expect(focused()).toBe(first)
    play.remove()
    expect(tab(mute)).toBe(true)
  })

  it('lets another layer keep the focus it took', () => {
    const other = document.createElement('button')
    other.dataset.dubwave = ''
    document.body.append(other)
    window.addEventListener(
      'focusin',
      () => {
        other.focus()
      },
      { capture: true, once: true }
    )
    tab(play)
    expect(focused()).toBe(other)
  })

  it('keeps Enter and Space on its buttons from the page', () => {
    const onKey = vi.fn()
    document.addEventListener('keydown', onKey)
    for (const key of ['Enter', ' ', 'f'])
      first.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, composed: true })
      )
    document.removeEventListener('keydown', onKey)
    expect(onKey).toHaveBeenCalledOnce()
  })

  it('stops following the page once destroyed', () => {
    order.destroy()
    home.focus()
    tab(play)
    expect(focused()).toBe(play)
  })
})
