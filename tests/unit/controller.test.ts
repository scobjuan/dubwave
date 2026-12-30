import { afterEach, describe, expect, it, vi } from 'vitest'

import { Controller } from '@/content/controller'
import type { OfferDeps } from '@/content/download-offer'
import { SCAN_DELAY_MS } from '@/detect/video-finder'
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings'
import { type SpeechEngine, SpeechError } from '@/speech/engine'
import type { DetectFn } from '@/translate/language-detection'
import type { TranslateFn } from '@/translate/lookahead'

import { mockI18n } from './support/i18n'
import { cue, FakeTrack, makeVideo } from './support/media'

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, SCAN_DELAY_MS + 50))

/** Download card dependencies that never offer anything. */
const quiet: OfferDeps = {
  ask: () => Promise.resolve({ ok: true, availability: 'available' }),
  download: () => Promise.resolve(),
  uiLanguage: 'en'
}

/** A detector that never knows the language. */
const unsure: DetectFn = () =>
  Promise.resolve({ isReliable: false, languages: [] })

/** A host that translates nothing (the tests that need translations bring their own). */
const untranslated: TranslateFn = () =>
  Promise.resolve({ ok: false, error: 'unavailable' })

/** A host that prefixes each line with the target language, like the e2e fake engine. */
const prefixing = vi.fn<TranslateFn>((pair, texts) =>
  Promise.resolve({
    ok: true,
    engine: 'fake',
    texts: texts.map((text) => `[${pair.target}] ${text}`)
  })
)

/** Records the shadow roots the layers attach (they are closed outside the e2e build). */
const captureRoots = (): ShadowRoot[] => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
  const attach = HTMLElement.prototype.attachShadow
  const roots: ShadowRoot[] = []
  vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (
    this: HTMLElement,
    init: ShadowRootInit
  ) {
    const root = attach.call(this, init)
    roots.push(root)
    return root
  })
  return roots
}

const hosts = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-dubwave]')
]

describe('Controller', () => {
  let controller: Controller | undefined

  afterEach(() => {
    controller?.stop()
    controller = undefined
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  const create = (
    settings: Settings = DEFAULT_SETTINGS,
    host: string | null = 'videos.example.com'
  ) => {
    controller = new Controller({
      doc: document,
      settings,
      host,
      buttonLabel: 'Dubwave subtitles',
      translation: quiet,
      detectLanguage: unsure,
      translateLines: untranslated
    })
    return controller
  }

  it('attaches a layer to each video and reports the frame state', () => {
    const track = new FakeTrack('subtitles', 'en')
    document.body.append(
      makeVideo(document, [track]).video,
      makeVideo(document).video
    )
    const ctrl = create()
    ctrl.start()
    expect(hosts()).toHaveLength(2)
    expect(ctrl.status()).toEqual({ videos: 2, active: false })
    expect(track.mode).toBe('disabled')

    ctrl.setActive(true)
    expect(ctrl.status()).toEqual({ videos: 2, active: true })
    expect(track.mode).toBe('hidden')
    track.say(cue('Hello'))

    ctrl.toggle()
    expect(ctrl.status().active).toBe(false)
    expect(track.mode).toBe('disabled')
    ctrl.toggle()
    ctrl.setActive(true)
    expect(track.mode).toBe('hidden')
  })

  it('turns on by itself on always-on sites, also when the site is added later', () => {
    document.body.append(makeVideo(document).video)
    const onSite: Settings = {
      ...DEFAULT_SETTINGS,
      alwaysOnSites: ['videos.example.com']
    }
    const first = create(onSite)
    first.start()
    expect(first.status().active).toBe(true)
    first.stop()

    const second = create()
    second.start()
    expect(second.status().active).toBe(false)
    second.applySettings({ ...DEFAULT_SETTINGS, theme: 'light' })
    expect(second.status().active).toBe(false)
    second.applySettings(onSite)
    expect(second.status().active).toBe(true)
    expect(hosts()[0]?.dataset.theme).toBe('dark')
  })

  it('creates layers for new videos in the current state and drops removed ones', async () => {
    const ctrl = create()
    ctrl.start()
    ctrl.setActive(true)
    const track = new FakeTrack('subtitles', 'en')
    const { video } = makeVideo(document, [track])
    document.body.append(video)
    await settle()
    expect(ctrl.status()).toEqual({ videos: 1, active: true })
    expect(track.mode).toBe('hidden')
    video.remove()
    await settle()
    expect(ctrl.status().videos).toBe(0)
    expect(hosts()).toHaveLength(0)
    expect(track.mode).toBe('disabled')
  })

  it('toggles from the floating button', () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
    const attach = HTMLElement.prototype.attachShadow
    const roots: ShadowRoot[] = []
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(
      function (this: HTMLElement, init: ShadowRootInit) {
        const root = attach.call(this, init)
        roots.push(root)
        return root
      }
    )
    document.body.append(makeVideo(document).video)
    const ctrl = create(DEFAULT_SETTINGS, null)
    ctrl.start()
    roots[0]?.querySelector<HTMLButtonElement>('.dw-fab')?.click()
    expect(ctrl.status().active).toBe(true)
  })

  it('reports state changes, not repeated requests', async () => {
    const onChange = vi.fn()
    controller = new Controller({
      doc: document,
      settings: DEFAULT_SETTINGS,
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: quiet,
      detectLanguage: unsure,
      translateLines: untranslated,
      onChange
    })
    controller.start()
    expect(onChange).not.toHaveBeenCalled()
    controller.setActive(true)
    controller.setActive(true)
    expect(onChange).toHaveBeenCalledOnce()
    document.body.append(makeVideo(document).video)
    await settle()
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('removes every layer on stop', () => {
    document.body.append(makeVideo(document).video)
    const ctrl = create()
    ctrl.start()
    ctrl.setActive(true)
    ctrl.stop()
    controller = undefined
    expect(hosts()).toHaveLength(0)
  })

  it('offers the download of the pair of the track and the target language', async () => {
    mockI18n('en')
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
    const attach = HTMLElement.prototype.attachShadow
    const roots: ShadowRoot[] = []
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(
      function (this: HTMLElement, init: ShadowRootInit) {
        const root = attach.call(this, init)
        roots.push(root)
        return root
      }
    )
    const ask = vi.fn<OfferDeps['ask']>(() =>
      Promise.resolve({ ok: true, availability: 'downloadable' })
    )
    const download = vi.fn<OfferDeps['download']>(() => Promise.resolve())
    document.body.append(
      makeVideo(document, [new FakeTrack('subtitles', 'es-MX')]).video
    )
    controller = new Controller({
      doc: document,
      settings: DEFAULT_SETTINGS,
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: { ask, download, uiLanguage: 'en-US' },
      detectLanguage: unsure,
      translateLines: untranslated
    })
    controller.start()
    expect(ask).not.toHaveBeenCalled()
    controller.setActive(true)
    await settle()
    expect(ask).toHaveBeenCalledWith({ source: 'es', target: 'en' })
    const card = roots[0]?.querySelector<HTMLElement>('.dw-dl')
    expect(card?.hidden).toBe(false)
    expect(card?.querySelector('.dw-dl__title')?.textContent).toBe(
      'Spanish → English needs a one-time download'
    )
    card?.querySelector<HTMLButtonElement>('.dw-dl__button--primary')?.click()
    expect(download).toHaveBeenCalledWith(
      { source: 'es', target: 'en' },
      { where: 'page' },
      expect.any(Function),
      expect.any(AbortSignal)
    )
    await settle()
    expect(card?.querySelector('.dw-dl__title')?.textContent).toBe(
      'Ready. Translating now.'
    )

    // A target that matches the track needs no translation and no card.
    controller.applySettings({ ...DEFAULT_SETTINGS, targetLanguage: 'es' })
    await settle()
    expect(ask).toHaveBeenCalledTimes(1)
    controller.setActive(false)
    await settle()
    expect(card?.hidden).toBe(true)
  })

  it('cancels a local model download from the card', async () => {
    mockI18n('en')
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
    const attach = HTMLElement.prototype.attachShadow
    const roots: ShadowRoot[] = []
    vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(
      function (this: HTMLElement, init: ShadowRootInit) {
        const root = attach.call(this, init)
        roots.push(root)
        return root
      }
    )
    const ask = vi.fn<OfferDeps['ask']>(() =>
      Promise.resolve({
        ok: true,
        availability: 'downloadable',
        download: { where: 'host', bytes: 24_000_000 }
      })
    )
    let signal: AbortSignal | undefined
    const download = vi.fn<OfferDeps['download']>(
      (_pair, _plan, _progress, abort) => {
        signal = abort
        return new Promise<void>(() => undefined)
      }
    )
    document.body.append(
      makeVideo(document, [new FakeTrack('subtitles', 'es')]).video
    )
    controller = new Controller({
      doc: document,
      settings: DEFAULT_SETTINGS,
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: { ask, download, uiLanguage: 'en-US' },
      detectLanguage: unsure,
      translateLines: untranslated
    })
    controller.start()
    controller.setActive(true)
    await settle()
    const card = roots[0]?.querySelector<HTMLElement>('.dw-dl')
    const buttons = () => [
      ...(card?.querySelectorAll<HTMLButtonElement>('.dw-dl__button') ?? [])
    ]
    buttons()[0]?.click()
    expect(buttons()[1]?.textContent).toBe('Cancel')
    buttons()[1]?.click()
    expect(signal?.aborted).toBe(true)
    expect(card?.querySelector('.dw-dl__text')?.textContent).toBe(
      '24 MB, kept on this device for next time.'
    )
  })

  it('detects the language of a track that declares none', async () => {
    const ask = vi.fn<OfferDeps['ask']>(() =>
      Promise.resolve({ ok: true, availability: 'available' })
    )
    const detect = vi.fn<DetectFn>(() =>
      Promise.resolve({
        isReliable: true,
        languages: [{ language: 'es', percentage: 97 }]
      })
    )
    const track = new FakeTrack('subtitles')
    track.cues = [
      cue('Uno: un pitido marca el inicio de cada línea.'),
      cue('Dos: el número grande es el número de línea.'),
      cue('Tres: este texto y el número cambian juntos.'),
      cue('Cuatro: adelanta y retrocede para revisar.'),
      cue('Cinco: prueba la pantalla completa.')
    ]
    const other = new FakeTrack('subtitles')
    const { video, list } = makeVideo(document, [track, other])
    document.body.append(video)
    controller = new Controller({
      doc: document,
      settings: DEFAULT_SETTINGS,
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: { ask, download: vi.fn(), uiLanguage: 'en' },
      detectLanguage: detect,
      translateLines: untranslated
    })
    controller.start()
    controller.setActive(true)
    await settle()
    expect(detect).toHaveBeenCalledOnce()
    expect(ask).toHaveBeenCalledWith({ source: 'es', target: 'en' })

    // The viewer picks another track: its language is unknown until detected again.
    other.mode = 'showing'
    list.dispatchEvent(new Event('change'))
    await settle()
    expect(detect).toHaveBeenCalledOnce()
    expect(ask).toHaveBeenCalledOnce()
  })

  it('translates ahead of playback and shows the translation under the original', async () => {
    mockI18n('en')
    const roots = captureRoots()
    prefixing.mockClear()
    const track = new FakeTrack('subtitles', 'en')
    track.cues = [
      cue('Hello there', 1),
      cue('See you', 20),
      cue('Far away', 40),
      cue('Much later', 70)
    ]
    const { video } = makeVideo(document, [track])
    document.body.append(video)
    controller = new Controller({
      doc: document,
      settings: { ...DEFAULT_SETTINGS, targetLanguage: 'es' },
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: quiet,
      detectLanguage: unsure,
      translateLines: prefixing
    })
    controller.start()
    controller.setActive(true)
    // From 0 s the lookahead wants the cues of the next 30 s.
    expect(prefixing).toHaveBeenCalledWith({ source: 'en', target: 'es' }, [
      'Hello there',
      'See you'
    ])
    const line = () => roots[0]?.querySelector('.dw-subs__line')?.textContent
    const original = () =>
      roots[0]?.querySelector('.dw-subs__original')?.textContent
    await settle()
    track.say(cue('Hello there', 1))
    expect(line()).toBe('[es] Hello there')
    expect(original()).toBe('Hello there')
    // Each line carries its language for screen readers.
    const langs = () =>
      ['.dw-subs__line', '.dw-subs__original'].map((selector) =>
        roots[0]?.querySelector(selector)?.getAttribute('lang')
      )
    expect(langs()).toEqual(['es', 'en'])

    // A seek asks for the cues around the new position.
    video.currentTime = 45
    video.dispatchEvent(new Event('seeked'))
    expect(prefixing).toHaveBeenLastCalledWith({ source: 'en', target: 'es' }, [
      'Much later'
    ])
    // Not translated yet: the original is the main line, with no second line.
    track.say(cue('Far away', 40))
    expect(line()).toBe('Far away')
    expect(original()).toBe('')
    expect(langs()[0]).toBe('en')

    // Off: nothing more is wanted and the video events are no longer followed.
    controller.setActive(false)
    const calls = prefixing.mock.calls.length
    video.dispatchEvent(new Event('timeupdate'))
    expect(prefixing.mock.calls.length).toBe(calls)

    // A target equal to the source needs no translation.
    controller.applySettings({ ...DEFAULT_SETTINGS, targetLanguage: 'en' })
    controller.setActive(true)
    track.say(cue('Hello there', 1))
    expect(line()).toBe('Hello there')
    expect(prefixing.mock.calls.length).toBe(calls)
  })

  it('says when no translator handles the pair', async () => {
    mockI18n('en')
    const roots = captureRoots()
    const ask = vi.fn<OfferDeps['ask']>(() =>
      Promise.resolve({ ok: true, availability: 'unavailable' })
    )
    document.body.append(
      makeVideo(document, [new FakeTrack('subtitles', 'ja')]).video
    )
    controller = new Controller({
      doc: document,
      settings: DEFAULT_SETTINGS,
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: { ask, download: vi.fn(), uiLanguage: 'en' },
      detectLanguage: unsure,
      translateLines: untranslated
    })
    controller.start()
    controller.setActive(true)
    await settle()
    const card = roots[0]?.querySelector<HTMLElement>('.dw-dl')
    expect(card?.hidden).toBe(false)
    expect(card?.querySelector('.dw-dl__title')?.textContent).toBe(
      'Japanese → English is not available yet'
    )
    expect(card?.querySelector('.dw-dl__text')?.textContent).toBe(
      'Subtitles stay in Japanese. Dubwave translates English and Spanish for now.'
    )
    const close = [
      ...(card?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    ].find((button) => !button.hidden)
    expect(close?.textContent).toBe('OK')
    close?.click()
    expect(card?.hidden).toBe(true)

    // Once per video and pair: turning Dubwave off and on does not show it again.
    controller.setActive(false)
    controller.setActive(true)
    await settle()
    expect(card?.hidden).toBe(true)
  })

  it('says when the subtitle language cannot be told', async () => {
    mockI18n('en')
    const roots = captureRoots()
    const track = new FakeTrack('subtitles')
    track.cues = Array.from({ length: 40 }, (_, index) =>
      cue(`Line number ${String(index)} with enough text`, index)
    )
    document.body.append(makeVideo(document, [track]).video)
    controller = create()
    controller.start()
    controller.setActive(true)
    await settle()
    const card = roots[0]?.querySelector<HTMLElement>('.dw-dl')
    expect(card?.querySelector('.dw-dl__title')?.textContent).toBe(
      'Could not tell the subtitle language'
    )
  })

  it('says when the translator keeps failing', async () => {
    mockI18n('en')
    const roots = captureRoots()
    vi.useFakeTimers()
    const translate = vi.fn<TranslateFn>(() =>
      Promise.resolve({ ok: false, error: 'failed' })
    )
    const track = new FakeTrack('subtitles', 'en')
    track.cues = [cue('Hello there', 1), cue('See you', 20)]
    document.body.append(makeVideo(document, [track]).video)
    controller = new Controller({
      doc: document,
      settings: { ...DEFAULT_SETTINGS, targetLanguage: 'es' },
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: quiet,
      detectLanguage: unsure,
      translateLines: translate
    })
    controller.start()
    controller.setActive(true)
    const card = () => roots[0]?.querySelector<HTMLElement>('.dw-dl')
    const title = () => card()?.querySelector('.dw-dl__title')?.textContent
    // Two failures: retries after 2 s and 4 s, no notice yet.
    await vi.advanceTimersByTimeAsync(SCAN_DELAY_MS + 2100)
    expect(card()?.hidden).toBe(true)
    await vi.advanceTimersByTimeAsync(4100)
    expect(title()).toBe('Translation paused')
    expect(card()?.classList.contains('dw-dl--failed')).toBe(true)
    vi.useRealTimers()
  })

  it('tries the translator again at once when the video plays', async () => {
    vi.useFakeTimers()
    const translate = vi.fn<TranslateFn>(() =>
      Promise.resolve({ ok: false, error: 'failed' })
    )
    const track = new FakeTrack('subtitles', 'en')
    track.cues = [cue('Hello there', 1)]
    const { video } = makeVideo(document, [track])
    document.body.append(video)
    controller = new Controller({
      doc: document,
      settings: { ...DEFAULT_SETTINGS, targetLanguage: 'es' },
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: quiet,
      detectLanguage: unsure,
      translateLines: translate
    })
    controller.start()
    controller.setActive(true)
    await vi.advanceTimersByTimeAsync(SCAN_DELAY_MS + 100)
    expect(translate).toHaveBeenCalledTimes(1)
    video.dispatchEvent(new Event('play'))
    await vi.advanceTimersByTimeAsync(10)
    expect(translate).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('starts translating once the model download is ready', async () => {
    mockI18n('en')
    const roots = captureRoots()
    let ready = false
    const translateLines = vi.fn<TranslateFn>((pair, texts) =>
      Promise.resolve(
        ready
          ? {
              ok: true,
              engine: 'fake',
              texts: texts.map((text) => `[${pair.target}] ${text}`)
            }
          : { ok: false, error: 'unavailable' }
      )
    )
    const download = vi.fn<OfferDeps['download']>(() => {
      ready = true
      return Promise.resolve()
    })
    const track = new FakeTrack('subtitles', 'es')
    track.cues = [cue('Hola', 1)]
    document.body.append(makeVideo(document, [track]).video)
    controller = new Controller({
      doc: document,
      settings: DEFAULT_SETTINGS,
      host: null,
      buttonLabel: 'Dubwave subtitles',
      translation: {
        ask: () => Promise.resolve({ ok: true, availability: 'downloadable' }),
        download,
        uiLanguage: 'en'
      },
      detectLanguage: unsure,
      translateLines
    })
    controller.start()
    controller.setActive(true)
    await settle()
    expect(translateLines).toHaveBeenCalledOnce()
    track.say(cue('Hola', 1))
    const line = () => roots[0]?.querySelector('.dw-subs__line')?.textContent
    expect(line()).toBe('Hola')

    roots[0]
      ?.querySelector<HTMLButtonElement>('.dw-dl__button--primary')
      ?.click()
    await settle()
    expect(translateLines).toHaveBeenCalledTimes(2)
    expect(line()).toBe('[en] Hola')
  })

  describe('dub', () => {
    /** A playing video at `time` with one English cue at 1 s, translated into Spanish. */
    const playing = (time = 1) => {
      const track = new FakeTrack('subtitles', 'en')
      track.cues = [cue('Hello there', 1)]
      const { video } = makeVideo(document, [track])
      Object.defineProperty(video, 'paused', { value: false, writable: true })
      Object.defineProperty(video, 'readyState', { value: 4, writable: true })
      video.currentTime = time
      document.body.append(video)
      return { track, video }
    }

    const engineOf = (speak: SpeechEngine['speak']) => ({
      id: 'fake',
      voices: vi.fn(async () => []),
      speak: vi.fn(speak),
      cancel: vi.fn()
    })

    const start = (
      engine: SpeechEngine | null,
      settings: Partial<Settings> = {}
    ) => {
      controller = new Controller({
        doc: document,
        settings: {
          ...DEFAULT_SETTINGS,
          targetLanguage: 'es',
          voices: { es: 'voice-es' },
          ...settings
        },
        host: null,
        buttonLabel: 'Dubwave subtitles',
        translation: quiet,
        detectLanguage: unsure,
        translateLines: prefixing,
        speech: () => engine
      })
      controller.start()
      controller.setActive(true)
      return controller
    }

    const cardTitle = (root: ShadowRoot | undefined) =>
      root?.querySelector('.dw-dl__title')?.textContent

    it('speaks the translated line with the chosen voice and stops on pause', async () => {
      mockI18n('en')
      const { video } = playing()
      const engine = engineOf(() => new Promise<number>(() => undefined))
      start(engine)
      await settle()
      // The fake translator's `[es] ` tag reads like a sound description: the voice leaves it out.
      expect(engine.speak).toHaveBeenCalledWith('Hello there', {
        voice: 'voice-es',
        lang: 'es',
        rate: 1
      })
      video.dispatchEvent(new Event('pause'))
      expect(engine.cancel).toHaveBeenCalled()

      // Off: the voice stops and the video events are no longer followed.
      controller?.setActive(false)
      engine.speak.mockClear()
      video.dispatchEvent(new Event('seeking'))
      video.dispatchEvent(new Event('play'))
      expect(engine.speak).not.toHaveBeenCalled()
    })

    it('lowers the original volume while the voice speaks', async () => {
      mockI18n('en')
      const { video } = playing()
      video.volume = 1
      const spoken = Promise.withResolvers<number>()
      const finish = spoken.resolve
      const engine = engineOf(() => spoken.promise)
      start(engine, { duckLevel: 20 })
      await settle()
      expect(video.volume).toBeCloseTo(0.2)
      controller?.applySettings({
        ...DEFAULT_SETTINGS,
        targetLanguage: 'es',
        duckLevel: 40
      })
      expect(video.volume).toBeCloseTo(0.4)
      finish(800)
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(video.volume).toBe(1)
    })

    it('brings the volume back at once when Dubwave turns off', async () => {
      mockI18n('en')
      const { video } = playing()
      video.volume = 1
      start(engineOf(() => new Promise<number>(() => undefined)))
      await settle()
      expect(video.volume).toBeCloseTo(0.15)
      controller?.setActive(false)
      expect(video.volume).toBe(1)
    })

    it('hides the subtitles in dub mode and stays silent in subtitles mode', async () => {
      mockI18n('en')
      const roots = captureRoots()
      const { track, video } = playing()
      const engine = engineOf(() => new Promise<number>(() => undefined))
      start(engine, { mode: 'dub' })
      await settle()
      track.say(cue('Hello there', 1))
      const subs = () => roots[0]?.querySelector<HTMLElement>('.dw-subs')
      expect(subs()?.hidden).toBe(true)
      expect(engine.speak).toHaveBeenCalledOnce()

      controller?.applySettings({
        ...DEFAULT_SETTINGS,
        targetLanguage: 'es',
        mode: 'subtitles'
      })
      expect(engine.cancel).toHaveBeenCalled()
      track.say(cue('Hello there', 1))
      expect(subs()?.hidden).toBe(false)
      video.dispatchEvent(new Event('seeking'))
      video.dispatchEvent(new Event('timeupdate'))
      expect(engine.speak).toHaveBeenCalledOnce()
    })

    it('asks for a click when the browser refuses to speak', async () => {
      mockI18n('en')
      const roots = captureRoots()
      playing()
      start(engineOf(() => Promise.reject(new SpeechError('not-allowed'))))
      await settle()
      expect(cardTitle(roots[0])).toBe('Click the video to hear the voice')
    })

    it('says there is no voice and brings the subtitles back in dub mode', async () => {
      mockI18n('en')
      const roots = captureRoots()
      const { track } = playing()
      start(null, { mode: 'dub' })
      await settle()
      expect(cardTitle(roots[0])).toBe('No Spanish voice on this device')
      track.say(cue('Hello there', 1))
      expect(roots[0]?.querySelector('.dw-subs__line')?.textContent).toBe(
        '[es] Hello there'
      )
    })

    it('stays silent on lines with nothing to say aloud', async () => {
      mockI18n('en')
      const { track } = playing()
      track.cues = [cue('♪ [Music] ♪', 1)]
      const engine = engineOf(() => Promise.resolve(1))
      start(engine)
      await settle()
      expect(engine.speak).not.toHaveBeenCalled()
    })

    it('does not speak target language subtitles nobody turned on', async () => {
      mockI18n('en')
      playing()
      const engine = engineOf(() => Promise.resolve(1))
      start(engine, { targetLanguage: 'auto' })
      await settle()
      expect(engine.speak).not.toHaveBeenCalled()
    })

    it('reads subtitles the viewer turned on in the target language as they are', async () => {
      mockI18n('en')
      const { track } = playing()
      track.mode = 'showing'
      const engine = engineOf(() => new Promise<number>(() => undefined))
      start(engine, { targetLanguage: 'en', voices: { en: 'voice-en' } })
      await settle()
      expect(engine.speak).toHaveBeenCalledWith('Hello there', {
        voice: 'voice-en',
        lang: 'en',
        rate: 1
      })
      expect(prefixing).not.toHaveBeenCalled()
      controller?.applySettings({
        ...DEFAULT_SETTINGS,
        targetLanguage: 'en',
        mode: 'subtitles'
      })
      expect(engine.cancel).toHaveBeenCalled()
    })
  })
})
