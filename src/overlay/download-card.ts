import { t } from '@/shared/i18n'

/** How long the "Ready" card stays before it closes by itself. */
export const READY_MS = 4000

/** What the card shows (approved mockup `docs/design/model-download.html`). */
export type CardState =
  | { kind: 'hidden' }
  | { kind: 'ask'; from: string; to: string }
  | { kind: 'downloading'; from: string; to: string; fraction: number }
  | { kind: 'ready' }
  | { kind: 'failed' }

/** What the card's buttons do. */
export interface CardActions {
  /** Download clicked: runs inside the click handler, so the browser sees a user gesture. */
  onDownload: () => void
  onDismiss: () => void
  onRetry: () => void
}

/**
 * The model download card of the in-page layer, next to the floating button: asks before a
 * one-time download, shows its progress and the outcome. Progress is announced to screen
 * readers every 25%. Built with DOM calls; every text is set with `textContent`.
 */
export class DownloadCard {
  readonly element: HTMLDivElement
  private readonly title: HTMLElement
  private readonly text: HTMLSpanElement
  private readonly progress: HTMLDivElement
  private readonly bar: HTMLDivElement
  private readonly percent: HTMLSpanElement
  private readonly primary: HTMLButtonElement
  private readonly secondary: HTMLButtonElement
  private readonly live: HTMLDivElement
  private state: CardState = { kind: 'hidden' }
  private announced = 0
  private readyTimer: ReturnType<typeof setTimeout> | undefined

  /**
   * @param doc - document that owns the nodes
   * @param actions - button callbacks
   */
  constructor(
    doc: Document,
    private readonly actions: CardActions
  ) {
    const make = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      className: string
    ): HTMLElementTagNameMap[K] => {
      const node = doc.createElement(tag)
      node.className = className
      return node
    }
    this.element = make('div', 'dw-dl')
    this.element.setAttribute('role', 'group')
    this.element.setAttribute('aria-labelledby', 'dw-dl-title')
    this.element.hidden = true
    this.title = make('strong', 'dw-dl__title')
    this.title.id = 'dw-dl-title'
    this.text = make('span', 'dw-dl__text')
    this.progress = make('div', 'dw-dl__progress')
    this.progress.setAttribute('role', 'progressbar')
    this.progress.setAttribute('aria-labelledby', 'dw-dl-title')
    this.progress.setAttribute('aria-valuemin', '0')
    this.progress.setAttribute('aria-valuemax', '100')
    this.bar = make('div', 'dw-dl__bar')
    this.progress.append(this.bar)
    this.percent = make('span', 'dw-dl__text')
    const row = make('div', 'dw-dl__row')
    this.primary = make('button', 'dw-dl__button dw-dl__button--primary')
    this.primary.type = 'button'
    this.secondary = make('button', 'dw-dl__button')
    this.secondary.type = 'button'
    row.append(this.primary, this.secondary)
    this.live = make('div', 'dw-dl__live')
    this.live.setAttribute('aria-live', 'polite')
    this.element.append(
      this.title,
      this.text,
      this.progress,
      this.percent,
      row,
      this.live
    )

    // Clicks stay inside the card: the page must not see them (for example as play or pause).
    this.element.addEventListener('click', (event) => {
      event.stopPropagation()
    })
    this.primary.addEventListener('click', () => {
      if (this.state.kind === 'ask') this.actions.onDownload()
      else if (this.state.kind === 'failed') this.actions.onRetry()
    })
    this.secondary.addEventListener('click', () => {
      this.actions.onDismiss()
    })
  }

  /** What the card shows now. */
  get current(): CardState {
    return this.state
  }

  /**
   * Shows a state; `ready` closes by itself after {@link READY_MS}.
   * @param state - new state
   */
  show(state: CardState): void {
    clearTimeout(this.readyTimer)
    if (state.kind !== 'downloading') this.announced = 0
    this.state = state
    this.element.hidden = state.kind === 'hidden'
    this.element.classList.toggle('dw-dl--failed', state.kind === 'failed')
    const set = (
      title: string,
      text: string,
      primary: string,
      secondary: string
    ): void => {
      this.title.textContent = title
      this.text.textContent = text
      this.primary.textContent = primary
      this.secondary.textContent = secondary
      this.text.hidden = text === ''
      this.primary.hidden = primary === ''
      this.secondary.hidden = secondary === ''
    }
    this.progress.hidden = state.kind !== 'downloading'
    this.percent.hidden = state.kind !== 'downloading'
    switch (state.kind) {
      case 'hidden':
        set('', '', '', '')
        break
      case 'ask':
        set(
          t('dlAskTitle', [state.from, state.to]),
          t('dlAskBrowser'),
          t('dlDownload'),
          t('dlNotNow')
        )
        break
      case 'downloading': {
        set(t('dlDownloading', [state.from, state.to]), '', '', '')
        const value = Math.round(Math.min(1, Math.max(0, state.fraction)) * 100)
        this.progress.setAttribute('aria-valuenow', String(value))
        this.bar.style.width = `${String(value)}%`
        this.percent.textContent = t('dlPercent', String(value))
        const step = Math.floor(value / 25) * 25
        if (step > this.announced) {
          this.announced = step
          this.live.textContent = t('dlProgressAnnounce', String(step))
        }
        break
      }
      case 'ready':
        set(t('dlReady'), '', '', '')
        this.live.textContent = t('dlReady')
        this.readyTimer = setTimeout(() => {
          this.show({ kind: 'hidden' })
        }, READY_MS)
        break
      case 'failed':
        set(t('dlFailed'), t('dlFailedHint'), t('dlRetry'), t('dlNotNow'))
        this.live.textContent = t('dlFailed')
        break
    }
  }

  /** Stops the pending timer. */
  destroy(): void {
    clearTimeout(this.readyTimer)
  }
}
