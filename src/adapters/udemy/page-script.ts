import { isUdemyUrl } from './pages'
import {
  isCaption,
  MAX_FILES,
  PAGE_TAG,
  type PageMessage,
  parseExtensionMessage,
  type UdemyCaption
} from './protocol'

/**
 * Page script of the Udemy adapter (ADR 0044). It runs in the page's own world and, while the
 * extension asks for it, reads the player's list of caption files from the React components
 * around the video. It only reads: it sends no request, changes nothing and never throws into
 * the page.
 */

/** Pause between two reads: the player announces neither a new choice nor a new lecture. */
export const POLL_MS = 500

/** Most components to climb from the video. */
const MAX_DEPTH = 1000

const FIBER = '__reactFiber$'
const INSTALLED = Symbol.for('dubwave.udemy.page')

/** The part of a React component node the script reads; every field may be missing. */
interface Fiber {
  return?: Fiber | null
  child?: Fiber | null
  sibling?: Fiber | null
  alternate?: Fiber | null
  stateNode?: unknown
  memoizedProps?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** The components around an element, nearest first, as React last rendered them. */
function componentsOf(element: Element): Fiber[] {
  const key = Object.keys(element).find((name) => name.startsWith(FIBER))
  if (!key) return []
  const chain: Fiber[] = []
  let fiber = Reflect.get(element, key) as Fiber | null | undefined
  while (fiber && chain.length < MAX_DEPTH) {
    chain.push(fiber)
    fiber = fiber.return
  }
  // React keeps two copies of each component, and the element may point to the old one: walk
  // down again from the root's current copy.
  const root = chain.at(-1)?.stateNode
  let current = isRecord(root) ? (root.current as Fiber | undefined) : undefined
  if (!current) return chain
  const fresh: Fiber[] = [current]
  for (const known of chain.slice(0, -1).reverse()) {
    let child: Fiber | null | undefined = current.child
    while (child && child !== known && child !== known.alternate)
      child = child.sibling
    if (!child) return chain
    fresh.push(child)
    current = child
  }
  return fresh.reverse()
}

/** The entries of an array, or of the array-like lists of the lecture player's store. */
function entriesOf(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value as unknown[]
  if (!isRecord(value) || typeof value.slice !== 'function') return null
  const copy: unknown = (value as { slice: () => unknown }).slice()
  return Array.isArray(copy) ? (copy as unknown[]) : null
}

/** One entry of the player's list: `locale` in lectures, `language` in course previews. */
function toCaption(entry: unknown): UdemyCaption | null {
  if (!isRecord(entry)) return null
  const lang = entry.locale ?? entry.language
  const caption = {
    lang: typeof lang === 'string' ? lang.replaceAll('_', '-') : null,
    src: entry.url,
    chosen: entry.mode === 'showing'
  }
  return isCaption(caption) ? caption : null
}

/**
 * Reads the caption files of the player from the components around its video.
 * @param video - the player's video element
 * @returns the files, or null when no component has a list
 */
export function captionsOf(video: Element): UdemyCaption[] | null {
  for (const { memoizedProps: props } of componentsOf(video)) {
    if (!isRecord(props)) continue
    const store = props.captionsStore
    const entries = entriesOf(isRecord(store) ? store.captions : props.captions)
    if (entries)
      return entries
        .map(toCaption)
        .filter((caption) => caption !== null)
        .slice(0, MAX_FILES)
  }
  return null
}

class PageScript {
  /** Sources that asked for the list: a new one may start before the old one stops. */
  private readers = 0
  private timer: number | null = null
  private sent = ''

  constructor(private readonly win: Window) {}

  install(): void {
    this.win.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== this.win) return
      const message = parseExtensionMessage(event.data)
      if (message) this.follow(message.kind === 'enable')
    })
  }

  private follow(on: boolean): void {
    this.readers = Math.max(0, this.readers + (on ? 1 : -1))
    if (on) {
      // The new source knows nothing yet.
      this.sent = ''
      this.report()
      this.timer ??= this.win.setInterval(() => {
        this.report()
      }, POLL_MS)
    } else if (this.readers === 0 && this.timer !== null) {
      this.win.clearInterval(this.timer)
      this.timer = null
    }
  }

  /** Sends the list when it changed. */
  private report(): void {
    try {
      let captions: UdemyCaption[] = []
      for (const video of this.win.document.querySelectorAll('video')) {
        const found = captionsOf(video)
        if (!found) continue
        captions = found
        break
      }
      const key = JSON.stringify(captions)
      if (key === this.sent) return
      this.sent = key
      const message: PageMessage = { tag: PAGE_TAG, captions }
      this.win.postMessage(message, this.win.location.origin)
    } catch {
      // A change in the player never breaks the page.
    }
  }
}

/**
 * Installs the page script once per page, on Udemy pages only.
 * @param win - the page's window (main world)
 * @returns true when it was installed now
 */
export function installPageScript(win: Window): boolean {
  const holder = win as unknown as Record<symbol, unknown>
  if (holder[INSTALLED]) return false
  try {
    if (!isUdemyUrl(new URL(win.location.href))) return false
    Object.defineProperty(holder, INSTALLED, { value: true })
    new PageScript(win).install()
    return true
  } catch {
    return false
  }
}
