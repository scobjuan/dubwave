import { holds, playerOf } from './button-spot'

type Direction = 'forward' | 'back'

/** What {@link FocusOrder} needs from its layer. */
export interface FocusOrderOptions {
  video: HTMLVideoElement
  /** The layer's host element, as the page sees it. */
  host: HTMLElement
  /** The layer's root inside the shadow tree. */
  root: HTMLElement
}

/**
 * Puts the layer's controls just before the player's own in the keyboard order (ADR 0045). The
 * layer sits at the end of the page, dozens of Tab presses away on real sites, and moving it next
 * to the video would change the page's own tree and let its styles clip the layer. So a Tab press
 * that lands in the player stops at the layer first, and the next one goes on to where the browser
 * was going. Only Tab is followed: clicks and scripts of the page move the focus as always.
 */
export class FocusOrder {
  private readonly doc: Document
  private readonly events = new AbortController()
  /** Direction of the Tab press being handled now. */
  private tab: Direction | null = null
  /** The element that had the focus last. */
  private last: Element | null = null
  /** The layer already had its turn since the focus entered the player. */
  private offered = false
  /** The layer is handing the focus over after a Tab press on its last or first control. */
  private leaving = false
  /** Where Tab and Shift+Tab leave the layer to; null lets the browser choose. */
  private next: Element | null = null
  private previous: Element | null = null

  /**
   * @param options - the video and the layer's nodes
   */
  constructor(private readonly options: FocusOrderOptions) {
    this.doc = options.video.ownerDocument
    const { signal } = this.events
    const view = this.doc.defaultView
    const capture = { capture: true, signal }
    view?.addEventListener(
      'keydown',
      (event) => {
        this.follow(event)
      },
      capture
    )
    view?.addEventListener(
      'pointerdown',
      () => {
        this.offered = false
        this.tab = null
      },
      capture
    )
    this.doc.addEventListener(
      'focusin',
      (event) => {
        this.onFocus(event)
      },
      capture
    )
    this.doc.addEventListener(
      'fullscreenchange',
      () => {
        this.offered = false
      },
      { signal }
    )
    options.root.addEventListener('keydown', (event) => {
      this.onLayerKey(event)
    })
  }

  /** Removes the listeners from the page. */
  destroy(): void {
    this.events.abort()
  }

  private follow(event: KeyboardEvent): void {
    // The timer below can be late: a new key ends the previous press.
    this.tab = null
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey)
      return
    this.tab = event.shiftKey ? 'back' : 'forward'
    // The browser moves the focus right after the event; later moves are not from this press.
    setTimeout(() => {
      this.tab = null
    })
  }

  private onFocus(event: FocusEvent): void {
    const { host } = this.options
    const path = event.composedPath()
    const isOwn = path.includes(host)
    // The control itself, also in the open shadow root of a player.
    const target = isOwn ? host : (path[0] as Element)
    const { tab, last } = this
    const from = event.relatedTarget === null ? null : last
    this.last = target
    if (isOwn) {
      this.offered = true
      if (last === host) return
      // Reached at the end of the page: the browser knows what comes next.
      this.next = null
      this.previous = null
      return
    }
    // Taken away by a click or the page (YouTube does when playback starts): offered again.
    if (last === host && !tab && !this.leaving) this.offered = false
    // Another layer of Dubwave took this move.
    if (this.doc.activeElement?.hasAttribute('data-dubwave')) return
    const inside = this.inPlayer(target)
    const enters = tab === 'forward' && inside && !this.offered
    const goesBack =
      tab === 'back' &&
      from !== null &&
      (from === this.next || (!inside && this.inPlayer(from)))
    if (enters) this.enter(0, target, from)
    else if (goesBack) this.enter(-1, from, target)
    else if (!inside) this.offered = false
  }

  /** Gives the focus to a control of the layer; without controls the focus stays where it is. */
  private enter(
    index: number,
    next: Element | null,
    previous: Element | null
  ): void {
    const control = this.controls().at(index)
    if (!control) return
    control.focus({ preventScroll: true })
    this.next = next
    this.previous = previous
  }

  /** Leaves the layer after its last control or before its first one. */
  private onLayerKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      // For the focused button only: players use these keys to play and pause.
      event.stopPropagation()
      return
    }
    if (!this.tab) return
    const back = this.tab === 'back'
    const side = back
      ? Node.DOCUMENT_POSITION_PRECEDING
      : Node.DOCUMENT_POSITION_FOLLOWING
    const current = event.target as Element
    const hasMore = this.controls().some(
      (control) => (current.compareDocumentPosition(control) & side) !== 0
    )
    const goal = back ? this.previous : this.next
    if (hasMore || !goal?.isConnected) return
    this.tab = null
    this.leaving = true
    ;(goal as HTMLElement).focus()
    this.leaving = false
    // A control the player hid meanwhile takes no focus: then the browser chooses.
    if (this.doc.activeElement !== this.options.host) event.preventDefault()
  }

  private controls(): HTMLElement[] {
    const { host, root } = this.options
    if (host.style.display === 'none') return []
    return [...root.querySelectorAll('button')].filter(
      (button) => !button.closest('[hidden]')
    )
  }

  private inPlayer(element: Element): boolean {
    const { video } = this.options
    const { fullscreenElement } = this.doc
    // In fullscreen there is nothing else to go to.
    if (fullscreenElement && holds(fullscreenElement, video)) return true
    return holds(playerOf(video), element)
  }
}
