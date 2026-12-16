import { t } from '@/shared/i18n'

/** How long the "Ready" card stays before it closes by itself. */
export const READY_MS = 4000

/** How long a notice stays before it closes by itself (approved mockup). */
export const NOTICE_MS = 8000

/**
 * Why the lines stay in the original language when there is nothing to download (approved mockup
 * `docs/design/translation-states.html`): no translator for the pair, the subtitle language is
 * unknown, or the translator stopped answering.
 */
export type Notice =
  /** `source`: the subtitle language as it reads mid-sentence; `languages`: what Dubwave translates. */
  | {
      notice: 'unavailable'
      from: string
      to: string
      source: string
      languages: string
    }
  | { notice: 'unknown' }
  | { notice: 'paused' }
  /** The browser refused to speak before the viewer interacted with the page (ADR 0031). */
  | { notice: 'voice-blocked' }
  /** No local voice for the language, named as it reads mid-sentence. */
  | { notice: 'no-voice'; language: string }

/** What the card shows (approved mockups `model-download.html` and `translation-states.html`). */
export type CardState =
  | { kind: 'hidden' }
  /** `size`: megabytes of a local model download (Bergamot); absent for the browser's own. */
  | { kind: 'ask'; from: string; to: string; size?: string }
  /**
   * `sizes`: megabytes so far and in all, for a local model download. Every download can be
   * cancelled: a local one in the host, the browser's own by closing its window (ADR 0034).
   */
  | {
      kind: 'downloading'
      from: string
      to: string
      fraction: number
      sizes?: { loaded: string; total: string }
    }
  /** The Dubwave window of a browser download waits for its click (ADR 0038). */
  | { kind: 'waiting'; from: string; to: string }
  | { kind: 'checking' }
  | { kind: 'ready' }
  | { kind: 'failed' }
  | ({ kind: 'notice' } & Notice)

/**
 * Title, text and close button of a notice.
 * @param notice - the notice
 * @returns the three texts
 */
function noticeTexts(notice: Notice): [string, string, string] {
  switch (notice.notice) {
    case 'unavailable':
      return [
        t('noticeUnavailableTitle', [notice.from, notice.to]),
        t('noticeUnavailableText', [notice.source, notice.languages]),
        t('noticeOk')
      ]
    case 'unknown':
      return [t('noticeUnknownTitle'), t('noticeUnknownText'), t('noticeOk')]
    case 'paused':
      return [t('noticePausedTitle'), t('noticePausedText'), t('noticeHide')]
    case 'voice-blocked':
      return [
        t('noticeVoiceBlockedTitle'),
        t('noticeVoiceBlockedText'),
        t('noticeOk')
      ]
    case 'no-voice':
      return [
        t('noticeNoVoiceTitle', notice.language),
        t('noticeNoVoiceText', notice.language),
        t('noticeOk')
      ]
  }
}

/** What the card's buttons do. */
export interface CardActions {
  /** Download clicked: runs inside the click handler, so the browser sees a user gesture. */
  onDownload: () => void
  onDismiss: () => void
  onRetry: () => void
  /** Cancel clicked during a local model download. */
  onCancel: () => void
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
      const { kind } = this.state
      if (kind === 'downloading' || kind === 'waiting') this.actions.onCancel()
      else if (this.state.kind === 'notice') this.show({ kind: 'hidden' })
      else this.actions.onDismiss()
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
    this.element.classList.toggle(
      'dw-dl--failed',
      state.kind === 'failed' ||
        (state.kind === 'notice' && state.notice === 'paused')
    )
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
    const busy =
      state.kind === 'downloading' ||
      state.kind === 'checking' ||
      state.kind === 'waiting'
    this.progress.hidden = !busy
    this.percent.hidden = state.kind !== 'downloading'
    // While checking or waiting, the bar sweeps and is decoration (approved mockup): screen
    // readers get the title. A download that has received nothing yet sweeps too (ADR 0038).
    const sweeps =
      state.kind === 'checking' ||
      state.kind === 'waiting' ||
      (state.kind === 'downloading' && !(state.fraction > 0))
    this.progress.classList.toggle('dw-dl__progress--checking', sweeps)
    if (sweeps) this.bar.style.width = ''
    if (state.kind === 'checking' || state.kind === 'waiting')
      this.progress.setAttribute('aria-hidden', 'true')
    else this.progress.removeAttribute('aria-hidden')
    switch (state.kind) {
      case 'hidden':
        set('', '', '', '')
        break
      case 'ask':
        set(
          t('dlAskTitle', [state.from, state.to]),
          state.size === undefined
            ? t('dlAskBrowser')
            : t('dlAskLocal', state.size),
          t('dlDownload'),
          t('dlNotNow')
        )
        break
      case 'downloading': {
        const { sizes } = state
        const value = Math.round(Math.min(1, Math.max(0, state.fraction)) * 100)
        set(
          t('dlDownloading', [state.from, state.to]),
          sweeps ? t('dlStarting') : '',
          '',
          t('dlCancel')
        )
        this.progress.setAttribute('aria-valuenow', String(value))
        if (!sweeps) this.bar.style.width = `${String(value)}%`
        this.percent.textContent = sizes
          ? t('dlProgressMb', [sizes.loaded, sizes.total])
          : t('dlPercent', String(value))
        const step = Math.floor(value / 25) * 25
        if (step > this.announced) {
          this.announced = step
          this.live.textContent = t('dlProgressAnnounce', String(step))
        }
        break
      }
      case 'waiting':
        set(t('dlWaiting'), t('dlWaitingHint'), '', t('dlCancel'))
        this.live.textContent = t('dlWaiting')
        break
      case 'checking':
        set(t('dlChecking'), t('dlCheckingHint'), '', '')
        this.live.textContent = t('dlChecking')
        break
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
      case 'notice': {
        const [title, text, close] = noticeTexts(state)
        set(title, text, '', close)
        this.live.textContent = title
        this.readyTimer = setTimeout(() => {
          this.show({ kind: 'hidden' })
        }, NOTICE_MS)
        break
      }
    }
  }

  /** Stops the pending timer. */
  destroy(): void {
    clearTimeout(this.readyTimer)
  }
}
