import { afterEach, describe, expect, it, vi } from 'vitest'

import { Controller } from '@/content/controller'
import { SCAN_DELAY_MS } from '@/detect/video-finder'
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings'

import { cue, FakeTrack, makeVideo } from './support/media'

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, SCAN_DELAY_MS + 50))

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
      buttonLabel: 'Dubwave subtitles'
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
})
