import { isLanguageTag } from '../language-tag'
import { isYoutubeUrl } from './pages'
import {
  isVideoId,
  MAX_BODY,
  PAGE_TAG,
  type PageMessage,
  parseExtensionMessage
} from './protocol'

/**
 * Page script of the YouTube adapter (ADR 0033). It runs in the page's own world, keeps a copy of
 * the timed text the player downloads, and turns the player's captions on and off when the
 * extension asks. It never sends a request of its own and never throws into the page.
 */

/** The subset of the YouTube player API the script uses; every method may be missing. */
interface Player {
  getOption?: (module: string, option: string) => unknown
  setOption?: (module: string, option: string, value: unknown) => void
  loadModule?: (module: string) => void
  unloadModule?: (module: string) => void
  getVideoData?: () => unknown
  getPlayerResponse?: () => unknown
}

/** A caption track as the player lists it. */
interface PlayerTrack {
  languageCode: string
  kind?: string
}

/** Where a timed text response came from. */
interface Timedtext {
  videoId: string
  lang: string
}

/** A timed text payload kept for the extension. */
interface Payload extends Timedtext {
  body: string
}

/** Attempts to turn the captions on while the player loads, and the pause between them. */
export const CAPTION_ATTEMPTS = 20
export const ATTEMPT_MS = 500
/** Payloads kept for a later "enable" (the player downloads each track once). */
export const KEPT_PAYLOADS = 6

const HOOKED = Symbol.for('dubwave.youtube.page')

/** Media events (captured on the document) after which the player may hold another video. */
export const SYNC_EVENTS = ['loadedmetadata', 'playing'] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * Reads the video and language of a timed text request: the path is `/api/timedtext` and the
 * format `json3`. YouTube's own translations (`tlang`) are in the translated language.
 * @param raw - request address
 * @param base - address of the page, for relative requests
 * @returns where the payload came from, or null for any other request
 */
export function timedtextOf(raw: string, base: string): Timedtext | null {
  let url: URL
  try {
    url = new URL(raw, base)
  } catch {
    return null
  }
  if (!url.pathname.endsWith('/api/timedtext')) return null
  if (url.searchParams.get('fmt') !== 'json3') return null
  const videoId = url.searchParams.get('v')
  const lang = url.searchParams.get('tlang') ?? url.searchParams.get('lang')
  return isVideoId(videoId) && isLanguageTag(lang) ? { videoId, lang } : null
}

const trackOf = (value: unknown): PlayerTrack | null =>
  isRecord(value) && typeof value.languageCode === 'string'
    ? (value as unknown as PlayerTrack)
    : null

const rendererOf = (player: Player): Record<string, unknown> | null => {
  const response = player.getPlayerResponse?.()
  const captions = isRecord(response) ? response.captions : undefined
  const renderer = isRecord(captions)
    ? captions.playerCaptionsTracklistRenderer
    : undefined
  return isRecord(renderer) ? renderer : null
}

const responseTracks = (renderer: Record<string, unknown> | null) =>
  Array.isArray(renderer?.captionTracks)
    ? (renderer.captionTracks as unknown[]).flatMap(
        (item) => trackOf(item) ?? []
      )
    : []

/**
 * Tracks the player offers: its captions module list, else the player response.
 * @param player - the player element
 * @returns the tracks, possibly empty
 */
export function playerTracks(player: Player): PlayerTrack[] {
  const listed = player.getOption?.('captions', 'tracklist')
  if (Array.isArray(listed) && listed.length > 0)
    return listed.flatMap((item) => trackOf(item) ?? [])
  return responseTracks(rendererOf(player))
}

/**
 * Language of the player's default caption track for the default audio track, if it says.
 * @param player - the player element
 * @returns the language code, or null
 */
export function defaultLanguage(player: Player): string | null {
  const renderer = rendererOf(player)
  const audio = Array.isArray(renderer?.audioTracks)
    ? (renderer.audioTracks as unknown[])
    : []
  const index =
    typeof renderer?.defaultAudioTrackIndex === 'number'
      ? renderer.defaultAudioTrackIndex
      : 0
  const chosen = audio[index]
  const captionIndex = isRecord(chosen)
    ? chosen.defaultCaptionTrackIndex
    : undefined
  if (typeof captionIndex !== 'number') return null
  return responseTracks(renderer)[captionIndex]?.languageCode ?? null
}

/**
 * The language spoken in the video: automatic captions exist only in that language, else the
 * player's default track says it.
 * @param player - the player element
 * @returns the language tag, or null when the player does not say
 */
export function spokenLanguage(player: Player): string | null {
  const automatic = playerTracks(player).find((track) => track.kind === 'asr')
  const language = automatic?.languageCode ?? defaultLanguage(player)
  return isLanguageTag(language) ? language : null
}

const primary = (code: string): string => code.split('-')[0] ?? code

/**
 * The track to turn on, in the language spoken in the video: automatic captions exist only in
 * that language, else the player's default track says it. A track a person wrote in that
 * language comes first, then the automatic one. Without either hint, the first written track.
 * @param tracks - tracks the player offers (a video may list dozens of translations)
 * @param fallbackLanguage - the player's default caption language, if known
 * @returns the track, or null when the video has none
 */
export function preferredTrack(
  tracks: PlayerTrack[],
  fallbackLanguage: string | null = null
): PlayerTrack | null {
  const automatic = tracks.find((track) => track.kind === 'asr')
  const spoken = automatic?.languageCode ?? fallbackLanguage
  const written = tracks.filter((track) => track.kind !== 'asr')
  if (spoken) {
    const match =
      written.find((track) => track.languageCode === spoken) ??
      written.find((track) => primary(track.languageCode) === primary(spoken))
    if (match) return match
  }
  return automatic ?? written[0] ?? null
}

/** State of the page script in one page. */
class PageScript {
  private enabled = false
  /** Video the player had at the last sync. */
  private current: string | null = null
  /** Whether the script turned the captions on, so it turns them off again. */
  private turnedOn = false
  private attempt: number | null = null
  private readonly kept = new Map<string, Payload>()

  constructor(private readonly win: Window & typeof globalThis) {}

  install(): void {
    this.hookFetch()
    this.hookXhr()
    this.win.addEventListener('message', (event) => {
      this.safely(() => {
        this.onMessage(event)
      })
    })
    // The player reports the new video only once it loads it: `yt-navigate-finish` can come
    // first, so every new media load syncs again (media events do not bubble: capture them).
    const sync = (): void => {
      this.safely(() => {
        this.sync(false)
      })
    }
    this.win.document.addEventListener('yt-navigate-finish', sync)
    for (const type of SYNC_EVENTS)
      this.win.document.addEventListener(type, sync, true)
  }

  private safely(run: () => void): void {
    try {
      run()
    } catch {
      // Never break the page.
    }
  }

  private player(): Player | null {
    return this.win.document.getElementById('movie_player') as Player | null
  }

  private videoId(): string | null {
    const data = this.player()?.getVideoData?.()
    const id = isRecord(data) ? data.video_id : undefined
    return isVideoId(id) ? id : null
  }

  private post(message: PageMessage): void {
    this.win.postMessage(message, this.win.location.origin)
  }

  /** Sends a payload of the current video, with the language the player says is spoken. */
  private postCaptions(payload: Payload): void {
    const player = this.player()
    this.post({
      tag: PAGE_TAG,
      kind: 'captions',
      ...payload,
      spoken: player ? spokenLanguage(player) : null
    })
  }

  private onMessage(event: MessageEvent): void {
    if (event.source !== this.win) return
    const request = parseExtensionMessage(event.data)
    if (!request) return
    if (request.kind === 'enable') this.enable()
    else this.disable()
  }

  private enable(): void {
    this.enabled = true
    this.sync(true)
  }

  /**
   * Tells the extension which video the player has and resends what is kept for it. A new video
   * also gets its captions turned on.
   * @param force - turn the captions on even when the video did not change
   */
  private sync(force: boolean): void {
    const videoId = this.videoId()
    const changed = videoId !== this.current
    this.current = videoId
    if (!this.enabled) return
    this.post({ tag: PAGE_TAG, kind: 'video', videoId })
    for (const payload of this.kept.values())
      if (payload.videoId === videoId) this.postCaptions(payload)
    if (changed || force) this.startCaptions()
  }

  private disable(): void {
    this.enabled = false
    this.stopAttempts()
    if (!this.turnedOn) return
    this.turnedOn = false
    const player = this.player()
    player?.setOption?.('captions', 'track', {})
    player?.unloadModule?.('captions')
  }

  /** Turns the captions on, retrying while the player or its track list is still loading. */
  private startCaptions(): void {
    this.stopAttempts()
    let left = CAPTION_ATTEMPTS
    const tryOnce = (): void => {
      this.attempt = null
      if (!this.enabled || this.turnCaptionsOn()) return
      left -= 1
      if (left > 0) this.attempt = this.win.setTimeout(tryOnce, ATTEMPT_MS)
    }
    tryOnce()
  }

  private stopAttempts(): void {
    if (this.attempt !== null) this.win.clearTimeout(this.attempt)
    this.attempt = null
  }

  /** @returns true when the captions are on (or the player says the video has none). */
  private turnCaptionsOn(): boolean {
    const player = this.player()
    if (!player?.setOption) return false
    if (trackOf(player.getOption?.('captions', 'track'))) return true
    player.loadModule?.('captions')
    const track = preferredTrack(playerTracks(player), defaultLanguage(player))
    if (!track) return false
    player.setOption('captions', 'track', track)
    this.turnedOn = true
    return true
  }

  private found(url: string, body: string): void {
    const origin = timedtextOf(url, this.win.location.href)
    if (!origin || body.length > MAX_BODY) return
    const payload: Payload = { ...origin, body }
    const key = `${origin.videoId}|${origin.lang}`
    this.kept.delete(key)
    this.kept.set(key, payload)
    while (this.kept.size > KEPT_PAYLOADS) {
      const oldest = this.kept.keys().next().value
      if (oldest === undefined) break
      this.kept.delete(oldest)
    }
    if (!this.enabled) return
    // A payload of another video: the player has probably moved on, so sync first; a payload the
    // player does not report as current waits in `kept` for the next sync.
    if (origin.videoId !== this.current) this.sync(false)
    else this.postCaptions(payload)
  }

  private hookFetch(): void {
    const original = this.win.fetch.bind(this.win)
    const found = (url: string, body: string): void => {
      this.safely(() => {
        this.found(url, body)
      })
    }
    const base = this.win.location.href
    this.win.fetch = (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      const result = original(input, init)
      try {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : input.url
        if (timedtextOf(url, base))
          result
            .then((response) => response.clone().text())
            .then((body) => {
              found(url, body)
            })
            .catch(() => undefined)
      } catch {
        // Never break the page's request.
      }
      return result
    }
  }

  private hookXhr(): void {
    const proto = this.win.XMLHttpRequest.prototype
    const open = Reflect.get(proto, 'open') as (
      this: XMLHttpRequest,
      ...args: unknown[]
    ) => void
    const found = (url: string, body: string): void => {
      this.safely(() => {
        this.found(url, body)
      })
    }
    const base = this.win.location.href
    proto.open = function (this: XMLHttpRequest, ...args: unknown[]): void {
      try {
        const url = String(args[1])
        if (timedtextOf(url, base))
          this.addEventListener('load', () => {
            try {
              const body =
                this.responseType === '' || this.responseType === 'text'
                  ? this.responseText
                  : this.responseType === 'json'
                    ? JSON.stringify(this.response)
                    : null
              if (body !== null) found(url, body)
            } catch {
              // Never break the page's request.
            }
          })
      } catch {
        // Never break the page's request.
      }
      open.apply(this, args)
    }
  }
}

/**
 * Installs the page script once per page, on YouTube pages only.
 * @param win - the page's window (main world)
 * @returns true when it was installed now
 */
export function installPageScript(win: Window & typeof globalThis): boolean {
  const holder = win as unknown as Record<symbol, unknown>
  if (holder[HOOKED]) return false
  try {
    if (!isYoutubeUrl(new URL(win.location.href))) return false
    Object.defineProperty(holder, HOOKED, { value: true })
    new PageScript(win).install()
    return true
  } catch {
    return false
  }
}
