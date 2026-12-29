import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { pageScriptsFor } from '@/adapters/page-scripts'
import { NO_CONTEXT, type SubtitleUpdate } from '@/adapters/source'
import {
  captionsOf,
  installPageScript,
  POLL_MS
} from '@/adapters/udemy/page-script'
import {
  FIXTURE_PATH,
  isCaptionFile,
  isUdemyUrl,
  udemyPatterns
} from '@/adapters/udemy/pages'
import {
  EXTENSION_TAG,
  MAX_ADDRESS,
  MAX_FILES,
  PAGE_TAG,
  parseExtensionMessage,
  parsePageMessage
} from '@/adapters/udemy/protocol'
import {
  HIDE_CAPTIONS,
  udemyAdapter,
  UdemySource
} from '@/adapters/udemy/source'
import type { Cue } from '@/shared/cue'

const LECTURE = 'https://www.udemy.com/course/x/learn/lecture/1'
const file = (name: string, signature = 'a'): string =>
  `https://vtt-c.udemycdn.com/1/${name}.vtt?Signature=${signature}`

describe('Udemy addresses', () => {
  it('accepts Udemy pages, and fixture pages only in the e2e build', () => {
    const fixture = new URL(`http://127.0.0.1:4310${FIXTURE_PATH}lecture.html`)
    expect(isUdemyUrl(new URL(LECTURE))).toBe(true)
    expect(isUdemyUrl(new URL('https://udemy.example.com/'))).toBe(false)
    expect(isUdemyUrl(new URL('ftp://www.udemy.com/'))).toBe(false)
    expect(isUdemyUrl(fixture)).toBe(false)
    expect(isUdemyUrl(fixture, true)).toBe(true)
    expect(isUdemyUrl(new URL('http://127.0.0.1:4310/x'), true)).toBe(false)
    expect(udemyPatterns()).toEqual(['*://www.udemy.com/*'])
    expect(udemyPatterns(true)).toHaveLength(2)
    expect(pageScriptsFor(LECTURE)).toEqual(['/content-scripts/udemy-page.js'])
  })

  it('accepts caption files only on the content servers', () => {
    expect(isCaptionFile(file('en'))).toBe(true)
    expect(isCaptionFile('https://vtt-c.udemycdn.com/1/en.mp4')).toBe(false)
    expect(isCaptionFile('http://vtt-c.udemycdn.com/1/en.vtt')).toBe(false)
    expect(isCaptionFile('https://udemycdn.com.example.com/en.vtt')).toBe(false)
    expect(isCaptionFile('en.vtt')).toBe(false)
    expect(isCaptionFile('http://127.0.0.1:4310/sync.vtt')).toBe(false)
    expect(isCaptionFile('http://127.0.0.1:4310/sync.vtt', true)).toBe(true)
  })
})

describe('Udemy messages', () => {
  const caption = { lang: 'en-US', src: file('en'), chosen: true }

  it('accepts well-formed lists only', () => {
    const page = (captions: unknown, extra = {}) =>
      parsePageMessage({ tag: PAGE_TAG, captions, ...extra })
    expect(page([caption])?.captions).toEqual([caption])
    expect(page([])?.captions).toEqual([])
    expect(page('x')).toBeNull()
    expect(page([caption], { more: 1 })).toBeNull()
    expect(page([caption, { ...caption, chosen: 'yes' }])).toBeNull()
    expect(page([{ ...caption, more: 1 }])).toBeNull()
    expect(page([{ ...caption, lang: 'not a tag' }])).toBeNull()
    expect(page([{ ...caption, src: 1 }])).toBeNull()
    expect(
      page([{ ...caption, src: file('en', 'a'.repeat(MAX_ADDRESS)) }])
    ).toBeNull()
    expect(page([{ ...caption, src: 'https://example.com/en.vtt' }])).toBeNull()
    expect(
      page(Array.from({ length: MAX_FILES + 1 }, () => caption))
    ).toBeNull()
    expect(page([null])).toBeNull()
    expect(parsePageMessage(null)).toBeNull()
    expect(parsePageMessage({ tag: 'other', captions: [] })).toBeNull()
  })

  it('accepts the two requests of the extension only', () => {
    const tag = EXTENSION_TAG
    expect(parseExtensionMessage({ tag, kind: 'enable' })?.kind).toBe('enable')
    expect(parseExtensionMessage({ tag, kind: 'disable' })?.kind).toBe(
      'disable'
    )
    expect(parseExtensionMessage({ tag, kind: 'other' })).toBeNull()
    expect(parseExtensionMessage({ tag, kind: 'enable', more: 1 })).toBeNull()
    expect(parseExtensionMessage({ tag: 'other', kind: 'enable' })).toBeNull()
    expect(parseExtensionMessage('enable')).toBeNull()
  })
})

interface FakeFiber {
  memoizedProps?: unknown
  return?: FakeFiber | null
  child?: FakeFiber | null
  sibling?: FakeFiber | null
  alternate?: FakeFiber | null
  stateNode?: unknown
}

/** Gives an element React components, nearest first. */
const attach = (element: Element, ...props: unknown[]): FakeFiber[] => {
  const chain: FakeFiber[] = props.map((memoizedProps) => ({ memoizedProps }))
  chain.forEach((fiber, index) => {
    fiber.return = chain[index + 1] ?? null
  })
  Object.assign(element, { __reactFiber$test: chain[0] })
  return chain
}

/** The array-like list of the lecture player's store. */
const storeOf = (...captions: unknown[]) => ({
  captionsStore: {
    captions: { length: captions.length, slice: () => captions }
  }
})
const english = { locale: 'en_US', url: file('en'), mode: 'showing' }
const german = { locale: 'de_DE', url: file('de'), mode: 'hidden' }

describe('captionsOf', () => {
  it('reads the store of the lecture player', () => {
    const video = document.createElement('video')
    attach(video, null, { className: 'x' }, storeOf(german, english))
    expect(captionsOf(video)).toEqual([
      { lang: 'de-DE', src: file('de'), chosen: false },
      { lang: 'en-US', src: file('en'), chosen: true }
    ])
  })

  it('reads the list of the preview player and skips broken entries', () => {
    const video = document.createElement('video')
    attach(video, {
      captions: [
        { language: 'en-US', url: file('en') },
        { language: 'en-US', url: 'https://example.com/en.vtt' },
        { url: file('en') },
        null
      ]
    })
    expect(captionsOf(video)).toEqual([
      { lang: 'en-US', src: file('en'), chosen: false }
    ])
  })

  it('finds nothing without React or without a list', () => {
    const video = document.createElement('video')
    expect(captionsOf(video)).toBeNull()
    attach(video, { captions: 'none' }, { captions: { slice: () => 'x' } })
    expect(captionsOf(video)).toBeNull()
  })

  it('reads the current copy of the components, not the old one', () => {
    const video = document.createElement('video')
    const [oldNode, oldRoot] = attach(video, storeOf(german), null)
    const node: FakeFiber = {
      memoizedProps: storeOf(english),
      alternate: oldNode ?? null
    }
    if (oldNode) oldNode.alternate = node
    const other: FakeFiber = { sibling: node }
    const root = { current: { child: other } as FakeFiber }
    if (oldRoot) oldRoot.stateNode = root
    expect(captionsOf(video)?.[0]?.lang).toBe('en-US')
    // The element is not under the current root: what it points to is all there is.
    root.current = { child: null }
    expect(captionsOf(video)?.[0]?.lang).toBe('de-DE')
  })
})

/** Delivers a window message as the browser would. */
const deliver = (
  win: EventTarget,
  data: unknown,
  options: { source?: unknown; origin?: string } = {}
): void => {
  const event = new Event('message')
  Object.defineProperties(event, {
    data: { value: data },
    source: { value: 'source' in options ? options.source : win },
    origin: { value: options.origin ?? window.location.origin }
  })
  win.dispatchEvent(event)
}

describe('installPageScript', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  const page = (href = LECTURE) => {
    const postMessage = vi.fn()
    const win = Object.assign(new EventTarget(), {
      location: { href, origin: 'https://www.udemy.com' },
      document,
      postMessage,
      setInterval: (run: () => void, ms: number) => setInterval(run, ms),
      clearInterval: (id: number) => {
        clearInterval(id)
      }
    })
    const ask = (kind: string, source: unknown = win) => {
      deliver(win, { tag: EXTENSION_TAG, kind }, { source })
    }
    return { win: win as unknown as Window, postMessage, ask }
  }

  it('installs once, on Udemy pages only', () => {
    const { win } = page()
    expect(installPageScript(win)).toBe(true)
    expect(installPageScript(win)).toBe(false)
    expect(installPageScript(page('https://example.com/').win)).toBe(false)
    expect(installPageScript(page('nowhere').win)).toBe(false)
  })

  it('reports the list on request and again when it changes, until everyone stops', () => {
    document.body.innerHTML = '<video></video><video></video>'
    const video = document.querySelectorAll('video')[1]!
    attach(video, storeOf(german))
    const { win, postMessage, ask } = page()
    installPageScript(win)
    vi.advanceTimersByTime(POLL_MS * 2)
    ask('enable', null)
    expect(postMessage).not.toHaveBeenCalled()
    ask('enable')
    expect(postMessage).toHaveBeenCalledExactlyOnceWith(
      {
        tag: PAGE_TAG,
        captions: [{ lang: 'de-DE', src: file('de'), chosen: false }]
      },
      'https://www.udemy.com'
    )
    vi.advanceTimersByTime(POLL_MS * 2)
    expect(postMessage).toHaveBeenCalledTimes(1)
    attach(video, storeOf(german, english))
    vi.advanceTimersByTime(POLL_MS)
    expect(postMessage).toHaveBeenCalledTimes(2)
    // The next lecture's source starts before the old one stops: it gets the list too.
    ask('enable')
    expect(postMessage).toHaveBeenCalledTimes(3)
    ask('disable')
    video.remove()
    vi.advanceTimersByTime(POLL_MS)
    expect(postMessage).toHaveBeenLastCalledWith(
      { tag: PAGE_TAG, captions: [] },
      'https://www.udemy.com'
    )
    ask('disable')
    ask('disable')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('never throws when the player changes shape', () => {
    document.body.innerHTML = '<video></video>'
    attach(document.querySelector('video')!, {
      get captionsStore() {
        throw new Error('changed')
      }
    })
    const { win, postMessage, ask } = page()
    installPageScript(win)
    ask('enable')
    expect(postMessage).not.toHaveBeenCalled()
  })
})

const line = (text: string, start: number): Cue => ({
  id: `${text}-${String(start)}`,
  start,
  end: start + 2,
  text
})

describe('UdemySource', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const setup = () => {
    const video = document.createElement('video')
    let now = 0
    Object.defineProperty(video, 'currentTime', { get: () => now })
    const posted: unknown[] = []
    vi.spyOn(window, 'postMessage').mockImplementation((data: unknown) => {
      posted.push(data)
    })
    const updates: SubtitleUpdate[] = []
    const calls: {
      src: string
      lang: string
      done: (cues: Cue[] | null) => void
    }[] = []
    const source = new UdemySource(
      video,
      (update) => updates.push(update),
      { target: () => 'es' },
      (_doc, src, lang, done) => calls.push({ src, lang, done })
    )
    const list = (...names: string[]) => ({
      tag: PAGE_TAG,
      captions: names.map((name) => {
        const [lang = '', signature = 'a', chosen] = name.split(' ')
        return { lang, src: file(lang, signature), chosen: chosen === 'on' }
      })
    })
    return {
      source,
      updates,
      calls,
      posted,
      list,
      at: (time: number) => {
        now = time
        video.dispatchEvent(new Event('timeupdate'))
      }
    }
  }

  it('asks for the list, reads the best file and hides the player captions', () => {
    const { source, updates, calls, posted, list, at } = setup()
    source.start()
    expect(posted).toEqual([{ tag: EXTENSION_TAG, kind: 'enable' }])
    expect(source.available).toBe(false)
    deliver(window, list('de-DE', 'es-ES', 'en-US'))
    expect(source.available).toBe(true)
    expect(calls.map((call) => call.lang)).toEqual(['en-US'])
    calls[0]?.done([line('Hello', 1), line('World', 4)])
    at(1.5)
    expect(updates.at(-1)).toMatchObject({ text: 'Hello', lang: 'en-US' })
    expect(source.sample(5)).toEqual(['Hello', 'World'])
    expect(source.upcoming(3.5, 9).map((cue) => cue.text)).toEqual(['World'])
    const styles = () =>
      [...document.querySelectorAll('style')].map((item) => item.textContent)
    expect(styles()).toContain(HIDE_CAPTIONS)
    source.stop()
    expect(styles()).not.toContain(HIDE_CAPTIONS)
    expect(posted.at(-1)).toEqual({ tag: EXTENSION_TAG, kind: 'disable' })
  })

  it('follows the viewer, keeps a file signed again and drops the last lecture', () => {
    const { source, updates, calls, list, at } = setup()
    source.start()
    deliver(window, list('de-DE', 'en-US'))
    calls[0]?.done([line('Hello', 0)])
    at(1)
    deliver(window, list('de-DE', 'en-US b'))
    expect(calls).toHaveLength(1)
    expect(source.picked).toBe(false)
    deliver(window, list('de-DE a on', 'en-US b'))
    expect(calls.at(-1)?.lang).toBe('de-DE')
    calls[1]?.done([line('Hallo', 0)])
    expect(updates.at(-1)?.text).toBe('Hallo')
    expect(source.picked).toBe(true)
    deliver(window, list())
    expect(updates.at(-1)).toMatchObject({ text: '', track: null })
    expect(source.available).toBe(false)
    source.stop()
  })

  it('drops a file still loading when the viewer goes back to the loaded one', () => {
    const { source, updates, calls, list } = setup()
    source.start()
    deliver(window, list('de-DE', 'en-US'))
    calls[0]?.done([line('Hello', 0)])
    deliver(window, list('de-DE a on', 'en-US'))
    deliver(window, list('de-DE', 'en-US'))
    calls[1]?.done([line('Hallo', 0)])
    expect(updates.at(-1)?.text).toBe('Hello')
    source.stop()
  })

  it('ignores messages from elsewhere and broken ones', () => {
    const { source, calls, list } = setup()
    source.start()
    deliver(window, list('en-US'), { source: null })
    deliver(window, list('en-US'), { origin: 'https://example.com' })
    deliver(window, { tag: PAGE_TAG })
    const trap = { tag: PAGE_TAG }
    Object.defineProperty(trap, 'captions', {
      enumerable: true,
      get: () => {
        throw new Error('trap')
      }
    })
    deliver(window, trap)
    expect(calls).toEqual([])
    source.stop()
    deliver(window, list('en-US'))
    expect(calls).toEqual([])
  })

  it('serves the videos of Udemy pages', () => {
    const video = document.createElement('video')
    expect(udemyAdapter.matches(video, new URL(LECTURE))).toBe(true)
    expect(udemyAdapter.matches(video, new URL('https://example.com/'))).toBe(
      false
    )
    expect(udemyAdapter.create(video, vi.fn(), NO_CONTEXT)).toBeInstanceOf(
      UdemySource
    )
  })
})
