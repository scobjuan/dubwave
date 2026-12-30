import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMark, IDLE_MS, Layer, SETTLE_MS } from '@/overlay/layer'
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings'

import type { FakeTrackList } from './support/media'
import { FakeVttCue, makeVideo } from './support/media'

let shadows: ShadowRoot[] = []

const shadowOf = (): ShadowRoot => {
  const root = shadows.at(-1)
  if (!root) throw new Error('no shadow root')
  return root
}

const q = (selector: string): HTMLElement => {
  const element = shadowOf().querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`missing ${selector}`)
  return element
}

const withSubs = (
  subtitles: Partial<Settings['subtitles']>,
  rest: Partial<Settings> = {}
): Settings => ({
  ...DEFAULT_SETTINGS,
  ...rest,
  subtitles: { ...DEFAULT_SETTINGS.subtitles, ...subtitles }
})

describe('Layer', () => {
  let layer: Layer | undefined
  let fullscreen: Element | null = null

  beforeEach(() => {
    shadows = []
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
    const attach = HTMLElement.prototype.attachShadow
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(
      function (this: HTMLElement, init: ShadowRootInit) {
        const root = attach.call(this, init)
        shadows.push(root)
        return root
      }
    )
    fullscreen = null
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreen
    })
  })

  afterEach(() => {
    layer?.destroy()
    layer = undefined
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  const create = (
    settings: Settings = DEFAULT_SETTINGS,
    rect?: { width: number; height: number }
  ) => {
    const { video } = makeVideo(document, [], rect)
    document.body.append(video)
    const onToggle = vi.fn()
    layer = new Layer({
      video,
      settings,
      label: 'Dubwave subtitles',
      lang: 'es',
      onToggle
    })
    return { video, onToggle, layer }
  }

  it('adds a closed shadow host over the video with a labelled button', () => {
    const { onToggle } = create()
    const host = document.querySelector<HTMLElement>('[data-dubwave]')
    expect(host).not.toBeNull()
    expect(host?.shadowRoot).toBeNull()
    expect(host?.style.position).toBe('fixed')
    expect(host?.style.width).toBe('640px')
    expect(host?.style.display).toBe('block')
    const button = q('.dw-fab')
    expect(button.getAttribute('aria-label')).toBe('Dubwave subtitles')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    button.click()
    expect(onToggle).toHaveBeenCalledOnce()
    expect(q('style')).toBeInstanceOf(HTMLStyleElement)
  })

  it('shows subtitles only while active and both lines only when they differ', () => {
    const { layer } = create()
    layer.show({ text: 'Hello', original: 'Hello' })
    expect(q('.dw-subs').hidden).toBe(true)

    layer.setActive(true)
    expect(q('.dw-fab').getAttribute('aria-pressed')).toBe('true')
    layer.show({ text: 'Hola', original: 'Hello' })
    expect(q('.dw-subs').hidden).toBe(false)
    expect(q('.dw-subs__line').textContent).toBe('Hola')
    expect(q('.dw-subs__original').textContent).toBe('Hello')

    layer.show({ text: 'Same', original: 'Same' })
    expect(q('.dw-subs__original').textContent).toBe('')

    layer.applySettings(withSubs({ show: 'translation' }))
    layer.show({ text: 'Hola', original: 'Hello' })
    expect(q('.dw-subs__original').textContent).toBe('')

    layer.show({ text: '', original: 'Hello' })
    expect(q('.dw-subs').hidden).toBe(true)

    layer.show({ text: '<img src=x onerror=alert(1)>', original: '' })
    expect(q('.dw-subs__line').querySelector('img')).toBeNull()

    layer.setActive(false)
    expect(q('.dw-subs').hidden).toBe(true)
  })

  it('applies display settings and announces lines when asked', () => {
    const { layer } = create()
    layer.applySettings(
      withSubs(
        { position: 'top', color: 'yellow', background: 40, size: 'l' },
        { theme: 'light', floatingButton: false, announce: true }
      )
    )
    const host = document.querySelector<HTMLElement>('[data-dubwave]')
    expect(host?.dataset.theme).toBe('light')
    expect(q('.dw-subs').classList.contains('dw-subs--top')).toBe(true)
    const root = q('.dw-layer')
    expect(root.style.getPropertyValue('--dw-subs-color')).toBe('#ffe14d')
    expect(root.style.getPropertyValue('--dw-subs-bg')).toBe(
      'rgb(8 10 14 / 40%)'
    )
    expect(root.style.getPropertyValue('--dw-subs-size')).toBe('22px')
    expect(q('.dw-fab').hidden).toBe(true)
    const live = q('.dw-live')
    expect(live.getAttribute('aria-live')).toBe('polite')
    layer.setActive(true)
    layer.show({ text: 'Line', original: '' })
    expect(live.textContent).toBe('Line')
  })

  it('tells the language of each line and of its own controls', () => {
    const { layer } = create({ ...DEFAULT_SETTINGS, announce: true })
    expect(q('.dw-layer').lang).toBe('es')
    layer.setActive(true)
    layer.show({
      text: 'Hola',
      original: 'Hello',
      lang: 'es',
      originalLang: 'en'
    })
    expect(q('.dw-subs__line').lang).toBe('es')
    expect(q('.dw-subs__original').lang).toBe('en')
    expect(q('.dw-live').lang).toBe('es')
    // Unknown: an empty lang, so that the interface language is not inherited.
    layer.show({ text: 'Hm', original: 'Hm' })
    expect(q('.dw-subs__line').getAttribute('lang')).toBe('')
  })

  it('announces a line again when it is said again after a pause', () => {
    const { layer } = create({ ...DEFAULT_SETTINGS, announce: true })
    layer.setActive(true)
    layer.show({ text: 'No', original: '' })
    layer.show({ text: '', original: '' })
    expect(q('.dw-live').textContent).toBe('')
    layer.show({ text: 'No', original: '' })
    expect(q('.dw-live').textContent).toBe('No')
  })

  it('hides the layer over tiny players', () => {
    create(DEFAULT_SETTINGS, { width: 120, height: 60 })
    const host = document.querySelector<HTMLElement>('[data-dubwave]')
    expect(host?.style.display).toBe('none')
  })

  it('follows the player into fullscreen and hides the idle button there', () => {
    vi.useFakeTimers()
    const { video } = create()
    const container = document.createElement('div')
    document.body.append(container)
    container.append(video)

    fullscreen = container
    document.dispatchEvent(new Event('fullscreenchange'))
    const host = document.querySelector<HTMLElement>('[data-dubwave]')
    expect(host?.parentElement).toBe(container)

    vi.advanceTimersByTime(IDLE_MS)
    expect(q('.dw-layer').classList.contains('dw-layer--idle')).toBe(true)
    document.dispatchEvent(new Event('pointermove'))
    expect(q('.dw-layer').classList.contains('dw-layer--idle')).toBe(false)

    fullscreen = video
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(host?.parentElement).toBe(document.body)

    fullscreen = null
    document.dispatchEvent(new Event('fullscreenchange'))
    vi.advanceTimersByTime(IDLE_MS)
    expect(q('.dw-layer').classList.contains('dw-layer--idle')).toBe(false)
  })

  it('uses a native track when the video element itself is fullscreen', () => {
    vi.stubGlobal('VTTCue', FakeVttCue)
    const { video, layer: created } = create()
    created.setActive(true)
    created.show({ text: 'Hola', original: 'Hello' })
    fullscreen = video
    document.dispatchEvent(new Event('fullscreenchange'))
    const track = (video.textTracks as unknown as FakeTrackList).tracks[0]!
    expect(track.mode).toBe('showing')
    expect(track.cues?.map((cue) => cue.text)).toEqual(['Hello\nHola'])
    created.show({ text: 'Solo', original: 'Solo' })
    expect(track.cues?.map((cue) => cue.text)).toEqual(['Solo'])
    fullscreen = null
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(track.mode).toBe('disabled')
    vi.unstubAllGlobals()
  })

  it('uses the native track when it starts while the video is already fullscreen', () => {
    vi.stubGlobal('VTTCue', FakeVttCue)
    const { video } = makeVideo(document)
    document.body.append(video)
    fullscreen = video
    layer = new Layer({
      video,
      settings: DEFAULT_SETTINGS,
      label: 'Dubwave subtitles',
      onToggle: vi.fn()
    })
    layer.setActive(true)
    layer.show({ text: 'Hola', original: 'Hola' })
    const track = (video.textTracks as unknown as FakeTrackList).tracks[0]!
    expect(track.mode).toBe('showing')
    expect(track.cues?.map((cue) => cue.text)).toEqual(['Hola'])
    vi.unstubAllGlobals()
  })

  describe('in the top layer', () => {
    let open: Set<Element>
    let show: ReturnType<typeof vi.fn>
    let hide: ReturnType<typeof vi.fn>

    beforeEach(() => {
      open = new Set()
      show = vi.fn(function (this: HTMLElement) {
        if (this.getAttribute('popover') === null)
          throw new Error('not a popover')
        open.add(this)
      })
      hide = vi.fn(function (this: HTMLElement) {
        open.delete(this)
      })
      Object.assign(HTMLElement.prototype, {
        showPopover: show,
        hidePopover: hide
      })
    })

    afterEach(() => {
      const proto = HTMLElement.prototype as Partial<HTMLElement>
      delete proto.showPopover
      delete proto.hidePopover
      vi.unstubAllGlobals()
    })

    const hostOf = () => document.querySelector<HTMLElement>('[data-dubwave]')!

    it('draws the layer above a fullscreen video element instead of a native track', () => {
      vi.stubGlobal('VTTCue', FakeVttCue)
      const { video, layer: created } = create()
      created.setActive(true)
      created.show({ text: 'Hola', original: 'Hola' })
      expect(hostOf().hasAttribute('popover')).toBe(false)

      fullscreen = video
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(hostOf().getAttribute('popover')).toBe('manual')
      expect(open.has(hostOf())).toBe(true)
      expect(
        (video.textTracks as unknown as FakeTrackList).tracks
      ).toHaveLength(0)
      expect(q('.dw-subs__line').textContent).toBe('Hola')

      // Shown again on every change, so it stays above whatever entered the top layer last.
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(hide).toHaveBeenCalledTimes(1)
      expect(show).toHaveBeenCalledTimes(2)

      fullscreen = null
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(open.has(hostOf())).toBe(false)
      expect(hostOf().hasAttribute('popover')).toBe(false)
    })

    it('joins the top layer when it starts while the video is already fullscreen', () => {
      const { video } = makeVideo(document)
      document.body.append(video)
      fullscreen = video
      layer = new Layer({
        video,
        settings: DEFAULT_SETTINGS,
        label: 'Dubwave subtitles',
        onToggle: vi.fn()
      })
      expect(open.has(hostOf())).toBe(true)
      layer.destroy()
      layer = undefined
      expect(open.size).toBe(0)
    })

    it('tolerates a popover the page or the browser already closed', () => {
      const { video } = create()
      fullscreen = video
      document.dispatchEvent(new Event('fullscreenchange'))
      hide.mockImplementation(() => {
        throw new Error('already closed')
      })
      fullscreen = null
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(hostOf().hasAttribute('popover')).toBe(false)
    })
  })

  describe('floating button spot', () => {
    let controlShown = true

    beforeEach(() => {
      controlShown = true
      const control = document.createElement('button')
      control.getBoundingClientRect = () =>
        DOMRect.fromRect({ x: 602, y: 28, width: 40, height: 40 })
      document.body.append(control)
      Object.defineProperty(document, 'elementsFromPoint', {
        configurable: true,
        value: (x: number, y: number) =>
          controlShown && x >= 602 && x <= 642 && y >= 28 && y <= 68
            ? [control]
            : []
      })
    })

    afterEach(() => {
      Reflect.deleteProperty(document, 'elementsFromPoint')
    })

    const spot = (): [string, string] => {
      const root = q('.dw-layer')
      return [
        root.style.getPropertyValue('--dw-fab-top'),
        root.style.getPropertyValue('--dw-fab-right')
      ]
    }

    it('moves below a player button that stays, and stays there while it fades out', () => {
      vi.useFakeTimers()
      const { video, layer } = create()
      expect(spot()).toEqual(['12px', '12px'])
      vi.advanceTimersByTime(SETTLE_MS)
      layer.update()
      expect(spot()).toEqual(['56px', '12px'])
      controlShown = false
      layer.update()
      expect(spot()).toEqual(['56px', '12px'])
      video.getBoundingClientRect = () =>
        DOMRect.fromRect({ x: 10, y: 20, width: 800, height: 450 })
      layer.update()
      expect(spot()).toEqual(['12px', '12px'])
    })

    it('ignores a control that covers the corner only for a moment', () => {
      vi.useFakeTimers()
      const { layer } = create()
      controlShown = false
      vi.advanceTimersByTime(SETTLE_MS)
      layer.update()
      controlShown = true
      layer.update()
      expect(spot()).toEqual(['12px', '12px'])
    })

    it('does not look for a spot while the button is off', () => {
      create({ ...DEFAULT_SETTINGS, floatingButton: false })
      expect(spot()).toEqual(['', ''])
    })
  })

  it('repositions on scroll and removes itself on destroy', async () => {
    const { video, layer: created } = create()
    video.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 800, height: 450 }) as DOMRect
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await new Promise((resolve) => setTimeout(resolve, 20))
    const host = document.querySelector<HTMLElement>('[data-dubwave]')
    expect(host?.style.width).toBe('800px')
    created.destroy()
    layer = undefined
    expect(document.querySelector('[data-dubwave]')).toBeNull()
  })
})

describe('createMark', () => {
  it('draws the two voices', () => {
    const svg = createMark(document)
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.children).toHaveLength(3)
  })
})
