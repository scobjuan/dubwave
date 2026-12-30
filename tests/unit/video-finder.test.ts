import { afterEach, describe, expect, it, vi } from 'vitest'

import { SCAN_DELAY_MS, SLICE_MS, VideoFinder } from '@/detect/video-finder'

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, SCAN_DELAY_MS + 50))

describe('VideoFinder', () => {
  let finder: VideoFinder | undefined

  afterEach(() => {
    finder?.stop()
    document.body.replaceChildren()
  })

  it('reports the videos already in the page, including open shadow roots', () => {
    const plain = document.createElement('video')
    const host = document.createElement('div')
    const shadowVideo = document.createElement('video')
    host.attachShadow({ mode: 'open' }).append(shadowVideo)
    document.body.append(plain, host)
    const onChange = vi.fn()
    finder = new VideoFinder(document, onChange)
    finder.start()
    expect(onChange).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenCalledWith([plain, shadowVideo])
  })

  it('follows videos added and removed later, in batches', async () => {
    const onChange = vi.fn()
    finder = new VideoFinder(document, onChange)
    finder.start()
    expect(onChange).not.toHaveBeenCalled()

    const video = document.createElement('video')
    document.body.append(video)
    document.body.append(document.createElement('p'))
    await settle()
    expect(onChange).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenLastCalledWith([video])

    video.remove()
    await settle()
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('watches shadow roots it discovered', async () => {
    const host = document.createElement('div')
    const shadow = host.attachShadow({ mode: 'open' })
    document.body.append(host)
    const onChange = vi.fn()
    finder = new VideoFinder(document, onChange)
    finder.start()
    const video = document.createElement('video')
    shadow.append(video)
    await settle()
    expect(onChange).toHaveBeenLastCalledWith([video])
  })

  it('stays quiet when nothing relevant changes and after stop', async () => {
    document.body.append(document.createElement('video'))
    const onChange = vi.fn()
    finder = new VideoFinder(document, onChange)
    finder.start()
    document.body.append(document.createElement('span'))
    await settle()
    expect(onChange).toHaveBeenCalledOnce()
    finder.stop()
    document.body.append(document.createElement('video'))
    await settle()
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('looks for shadow roots in slices on a slow page, and videos at once', async () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (now += SLICE_MS))
    for (let i = 0; i < 250; i += 1)
      document.body.append(document.createElement('p'))
    const host = document.createElement('div')
    const inside = document.createElement('video')
    host.attachShadow({ mode: 'open' }).append(inside)
    const plain = document.createElement('video')
    document.body.append(host, plain)
    const onChange = vi.fn()
    finder = new VideoFinder(document, onChange)
    finder.start()
    expect(onChange).toHaveBeenLastCalledWith([plain])
    await vi.waitFor(
      () => {
        expect(onChange).toHaveBeenLastCalledWith([plain, inside])
      },
      { timeout: 3000 }
    )
    vi.restoreAllMocks()
  })

  it('forgets a shadow root that left the page', async () => {
    const host = document.createElement('div')
    const video = document.createElement('video')
    host.attachShadow({ mode: 'open' }).append(video)
    document.body.append(host)
    const onChange = vi.fn()
    finder = new VideoFinder(document, onChange)
    finder.start()
    expect(onChange).toHaveBeenLastCalledWith([video])
    host.remove()
    await settle()
    expect(onChange).toHaveBeenLastCalledWith([])
  })
})
