import tokensCss from '@/shared/design/tokens.css?inline'
import { Pace } from '@/shared/pace'
import type { Settings } from '@/shared/settings'

import {
  type Box,
  CORNER,
  findSpot,
  isFarther,
  pageObstacles,
  playerOf,
  type Spot
} from './button-spot'
import { type CardActions, DownloadCard } from './download-card'
import { FocusOrder } from './focus-order'
import layerCss from './layer.css?inline'
import { NativeFallback } from './native-fallback'

/** Text to draw: the main line and, in dual mode, the original line above it. */
export interface LayerText {
  text: string
  original: string
  /** Languages of both lines, so that screen readers pronounce them right; absent if unknown. */
  lang?: string | null
  originalLang?: string | null
}

/** Smallest player that gets a layer; smaller videos are previews or ads. */
export const MIN_WIDTH = 160
export const MIN_HEIGHT = 90

/** Size of the floating button when it cannot be measured (2.75rem). */
const BUTTON_SIZE = 44

/**
 * How long a control must stay under the button before it moves (ADR 0041): while a page enters
 * fullscreen, its own header covers the resized video for a moment.
 */
export const SETTLE_MS = 400

/** Longest wait for another look at the player's controls on slow pages (ADR 0046). */
const MAX_SEARCH_MS = 2000

/** Inactivity before the button hides in fullscreen (ADR 0010). */
export const IDLE_MS = 3000

const SIZE_FACTOR: Record<Settings['subtitles']['size'], number> = {
  s: 0.04,
  m: 0.05,
  l: 0.062
}

const TEXT_COLOR: Record<Settings['subtitles']['color'], string> = {
  white: '#ffffff',
  yellow: '#ffe14d',
  cyan: '#7ff3ff'
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Builds the Dubwave mark with DOM calls (no HTML parsing on the host page).
 * @param doc - document that owns the nodes
 * @returns an `aria-hidden` SVG element
 */
export function createMark(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 48 48')
  svg.setAttribute('width', '28')
  svg.setAttribute('height', '28')
  svg.setAttribute('aria-hidden', 'true')
  const tile = doc.createElementNS(SVG_NS, 'rect')
  for (const [name, value] of Object.entries({
    class: 'dw-mark__tile',
    x: '0.5',
    y: '0.5',
    width: '47',
    height: '47',
    rx: '12.5'
  }))
    tile.setAttribute(name, value)
  const original = doc.createElementNS(SVG_NS, 'path')
  original.setAttribute('class', 'dw-mark__original')
  original.setAttribute('d', 'M23 8A13 13 0 0 0 23 34Z')
  const dub = doc.createElementNS(SVG_NS, 'path')
  dub.setAttribute('class', 'dw-mark__dub')
  dub.setAttribute('d', 'M25 14A13 13 0 0 1 25 40Z')
  svg.append(tile, original, dub)
  return svg
}

/** Options of a {@link Layer}. */
export interface LayerOptions {
  video: HTMLVideoElement
  settings: Settings
  /** Accessible name of the floating button. */
  label: string
  /** Interface language: the page around the layer may be in another one. */
  lang?: string
  onToggle: () => void
  /** Buttons of the model download card; without them the card does nothing. */
  card?: CardActions
}

const NO_CARD_ACTIONS: CardActions = {
  onDownload: () => undefined,
  onDismiss: () => undefined,
  onRetry: () => undefined,
  onCancel: () => undefined
}

/**
 * The in-page layer of one video: a closed shadow root positioned over the player with the
 * subtitle box and the floating button. Follows the player into fullscreen, also when the
 * `<video>` element itself is fullscreen (top layer, ADR 0025). All text is set with
 * `textContent` (subtitles are untrusted input).
 */
export class Layer {
  readonly host: HTMLDivElement
  /** Model download card next to the floating button. */
  readonly card: DownloadCard
  private readonly doc: Document
  private readonly root: HTMLDivElement
  private readonly subs: HTMLDivElement
  private readonly original: HTMLSpanElement
  private readonly line: HTMLSpanElement
  private readonly live: HTMLDivElement
  private readonly button: HTMLButtonElement
  private readonly resizeObserver: ResizeObserver | null
  private readonly interval: ReturnType<typeof setInterval>
  private readonly native: NativeFallback
  private readonly focusOrder: FocusOrder
  private settings: Settings
  private active = false
  private topLayer = false
  private frame = 0
  private idleTimer: ReturnType<typeof setTimeout> | undefined
  private spot: Spot = CORNER
  private spotFrame = ''
  private readonly search = new Pace(SETTLE_MS, MAX_SEARCH_MS)
  /** A farther spot seen at the last check, and since when (see {@link SETTLE_MS}). */
  private nextSpot: { spot: Spot; since: number } | null = null

  private readonly onViewportChange = (): void => {
    if (this.frame) return
    const view = this.doc.defaultView
    if (!view) return
    this.frame = view.requestAnimationFrame(() => {
      this.frame = 0
      this.update()
    })
  }

  private readonly onFullscreenChange = (): void => {
    this.place()
    this.wake()
  }

  private readonly onPointerMove = (): void => {
    this.wake()
  }

  /**
   * @param options - video, settings, button label and toggle callback
   */
  constructor(private readonly options: LayerOptions) {
    const { video } = options
    this.doc = video.ownerDocument
    this.settings = options.settings
    this.native = new NativeFallback(video)
    const doc = this.doc

    this.host = doc.createElement('div')
    this.host.dataset.dubwave = ''
    // Closed so that pages cannot read or restyle the layer; the e2e build opens it for the tests.
    const shadow = this.host.attachShadow({
      mode: import.meta.env.MODE === 'e2e' ? 'open' : 'closed'
    })
    const style = doc.createElement('style')
    style.textContent = `${tokensCss}\n${layerCss}`

    this.root = doc.createElement('div')
    this.root.className = 'dw-layer'
    if (options.lang) this.root.lang = options.lang

    this.subs = doc.createElement('div')
    this.subs.className = 'dw-subs'
    this.subs.hidden = true
    const box = doc.createElement('div')
    box.className = 'dw-subs__box'
    this.original = doc.createElement('span')
    this.original.className = 'dw-subs__original'
    this.line = doc.createElement('span')
    this.line.className = 'dw-subs__line'
    box.append(this.original, this.line)
    this.subs.append(box)

    this.live = doc.createElement('div')
    this.live.className = 'dw-live'

    this.button = doc.createElement('button')
    this.button.type = 'button'
    this.button.className = 'dw-fab'
    this.button.setAttribute('aria-label', options.label)
    this.button.title = options.label
    this.button.setAttribute('aria-pressed', 'false')
    this.button.append(createMark(doc))
    this.button.addEventListener('click', (event) => {
      event.stopPropagation()
      options.onToggle()
    })

    this.card = new DownloadCard(
      doc,
      options.card ?? NO_CARD_ACTIONS,
      this.button
    )

    this.root.append(
      this.subs,
      this.live,
      this.button,
      this.card.element,
      this.card.live
    )
    shadow.append(style, this.root)
    this.focusOrder = new FocusOrder({
      video,
      host: this.host,
      root: this.root
    })

    this.resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(this.onViewportChange)
    this.resizeObserver?.observe(video)
    const view = doc.defaultView
    view?.addEventListener('scroll', this.onViewportChange, {
      capture: true,
      passive: true
    })
    view?.addEventListener('resize', this.onViewportChange, { passive: true })
    doc.addEventListener('fullscreenchange', this.onFullscreenChange)
    doc.addEventListener('pointermove', this.onPointerMove, { passive: true })
    this.interval = setInterval(this.onViewportChange, 500)

    this.applySettings(options.settings)
    this.place()
  }

  /**
   * Turns subtitles on or off for this video and updates the button state.
   * @param active - whether Dubwave is on
   */
  setActive(active: boolean): void {
    this.active = active
    this.button.setAttribute('aria-pressed', String(active))
    if (!active) this.show({ text: '', original: '' })
  }

  /**
   * Applies display settings.
   * @param settings - current settings
   */
  applySettings(settings: Settings): void {
    this.settings = settings
    const { subtitles } = settings
    this.host.dataset.theme = settings.theme
    this.subs.classList.toggle('dw-subs--top', subtitles.position === 'top')
    this.root.style.setProperty('--dw-subs-color', TEXT_COLOR[subtitles.color])
    this.root.style.setProperty(
      '--dw-subs-bg',
      `rgb(8 10 14 / ${String(subtitles.background)}%)`
    )
    this.button.hidden = !settings.floatingButton
    this.live.setAttribute('aria-live', settings.announce ? 'polite' : 'off')
    this.update()
  }

  /**
   * Draws the current subtitle (empty text hides the box).
   * @param view - main line and original line
   */
  show(view: LayerText): void {
    const text = this.active ? view.text : ''
    const original =
      this.active &&
      this.settings.subtitles.show === 'both' &&
      view.original !== view.text
        ? view.original
        : ''
    const lang = view.lang ?? ''
    this.line.lang = lang
    this.original.lang = view.originalLang ?? ''
    this.line.textContent = text
    this.original.textContent = text ? original : ''
    this.subs.hidden = text === ''
    this.native.show(text && original ? `${original}\n${text}` : text)
    // Emptied between lines, so that a line said twice is announced twice.
    const announced = this.settings.announce ? text : ''
    if (this.live.textContent !== announced) {
      this.live.lang = lang
      this.live.textContent = announced
    }
  }

  /** Moves and sizes the layer over the video; hides it for tiny or hidden players. */
  update(): void {
    const rect = this.options.video.getBoundingClientRect()
    const visible =
      this.options.video.isConnected &&
      rect.width >= MIN_WIDTH &&
      rect.height >= MIN_HEIGHT
    const size = Math.max(
      14,
      Math.round(rect.height * SIZE_FACTOR[this.settings.subtitles.size])
    )
    this.root.style.setProperty('--dw-subs-size', `${String(size)}px`)
    this.host.style.cssText = [
      'all: initial',
      'position: fixed',
      'z-index: 2147483646',
      'pointer-events: none',
      `display: ${visible ? 'block' : 'none'}`,
      `left: ${String(rect.left)}px`,
      `top: ${String(rect.top)}px`,
      `width: ${String(rect.width)}px`,
      `height: ${String(rect.height)}px`
    ].join('; ')
    if (visible && !this.button.hidden) this.moveButton(rect)
  }

  /** Removes the layer and every listener. */
  destroy(): void {
    clearInterval(this.interval)
    clearTimeout(this.idleTimer)
    if (this.frame) this.doc.defaultView?.cancelAnimationFrame(this.frame)
    this.resizeObserver?.disconnect()
    const view = this.doc.defaultView
    view?.removeEventListener('scroll', this.onViewportChange, {
      capture: true
    })
    view?.removeEventListener('resize', this.onViewportChange)
    this.doc.removeEventListener('fullscreenchange', this.onFullscreenChange)
    this.doc.removeEventListener('pointermove', this.onPointerMove)
    this.setTopLayer(false)
    this.focusOrder.destroy()
    this.card.destroy()
    this.native.destroy()
    this.host.remove()
  }

  /**
   * Puts the host where it can be seen: inside the fullscreen element when it contains the
   * player (the top layer hides everything else), otherwise at the end of the page. When the
   * `<video>` element itself is fullscreen, the host joins the top layer above it (ADR 0025).
   * Checked on every placement, so a layer created during fullscreen is placed right too.
   */
  private place(): void {
    const fullscreen = this.doc.fullscreenElement
    const video = this.options.video
    const parent =
      fullscreen && fullscreen !== video && fullscreen.contains(video)
        ? fullscreen
        : ((this.doc.body as HTMLElement | null) ?? this.doc.documentElement)
    if (this.host.parentNode !== parent) parent.append(this.host)
    const videoFullscreen = fullscreen === video
    const raised = this.setTopLayer(videoFullscreen)
    // Without the top layer, the browser's own captions are the only way to draw over the video.
    this.native.setEnabled(videoFullscreen && !raised)
    this.update()
  }

  /**
   * Shows or hides the host as a manual popover. Shown after the video entered fullscreen, it
   * stacks above it in the top layer; it is shown again on every call so it stays the topmost.
   * @param on - whether the host should be in the top layer
   * @returns whether the host is in the top layer
   */
  private setTopLayer(on: boolean): boolean {
    const host = this.host
    if (this.topLayer) {
      this.topLayer = false
      try {
        host.hidePopover()
      } catch {
        // Already closed by the page or the browser.
      }
    }
    if (!on) {
      host.removeAttribute('popover')
      return false
    }
    try {
      host.setAttribute('popover', 'manual')
      host.showPopover()
      this.topLayer = true
    } catch {
      // No popover support: the caller falls back to the native track.
      host.removeAttribute('popover')
    }
    return this.topLayer
  }

  /**
   * Keeps the floating button off the player's own controls (ADR 0041). It moves once a farther
   * free spot has been found for {@link SETTLE_MS}, and that spot stays while the player keeps
   * its size, so the button does not jump back when the player fades its controls out; a new size
   * starts again from the corner.
   * @param rect - the video's box
   */
  private moveButton(rect: DOMRect): void {
    const frame: Box = {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom
    }
    const key = `${String(rect.width)}x${String(rect.height)}`
    if (key !== this.spotFrame) {
      this.spotFrame = key
      this.spot = CORNER
      this.nextSpot = null
    }
    if (this.search.wait === 0)
      this.settle(this.search.run(() => this.lookForSpot(frame)))
    this.root.style.setProperty('--dw-fab-top', `${String(this.spot.top)}px`)
    this.root.style.setProperty(
      '--dw-fab-right',
      `${String(this.spot.right)}px`
    )
  }

  private lookForSpot(frame: Box): Spot {
    const { host } = this
    return findSpot(
      frame,
      this.button.getBoundingClientRect().width || BUTTON_SIZE,
      pageObstacles(this.doc, frame, {
        isOwn: (element) => element === host,
        player: playerOf(this.options.video)
      })
    )
  }

  /**
   * Takes a farther spot once it has been found for {@link SETTLE_MS} in a row.
   * @param found - the spot found now
   */
  private settle(found: Spot): void {
    if (!isFarther(found, this.spot)) {
      this.nextSpot = null
      return
    }
    const now = Date.now()
    const seen = this.nextSpot
    if (seen?.spot.top !== found.top || seen.spot.right !== found.right)
      this.nextSpot = { spot: found, since: now }
    else if (now - seen.since >= SETTLE_MS) {
      this.spot = found
      this.nextSpot = null
    }
  }

  /** Shows the button again and, in fullscreen, hides it after a pause (ADR 0010). */
  private wake(): void {
    this.root.classList.remove('dw-layer--idle')
    clearTimeout(this.idleTimer)
    this.idleTimer = undefined
    if (!this.doc.fullscreenElement) return
    this.idleTimer = setTimeout(() => {
      this.root.classList.add('dw-layer--idle')
    }, IDLE_MS)
  }
}
