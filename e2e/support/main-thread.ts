import type { Page } from '@playwright/test'

/** Main-thread time of Dubwave's in-page code, from {@link measureDubwave}. */
export interface MainThreadUse {
  /** Milliseconds of work per second. */
  perSecond: number
  /** Longest stretch without giving the thread back, in milliseconds. */
  longest: number
}

/**
 * Profiles a page and adds up the time spent in Dubwave's content script and in the browser
 * functions it calls.
 * @param page - page with Dubwave in it
 * @param ms - how long to measure
 * @returns the time used
 */
export async function measureDubwave(
  page: Page,
  ms: number
): Promise<MainThreadUse> {
  const session = await page.context().newCDPSession(page)
  await session.send('Profiler.enable')
  await session.send('Profiler.setSamplingInterval', { interval: 500 })
  await session.send('Profiler.start')
  await page.waitForTimeout(ms)
  const { profile } = await session.send('Profiler.stop')
  await session.detach()

  // Nodes come as a tree of calls: whatever the content script calls is under it.
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
  const own = new Set<number>()
  const visit = (id: number, isOwn: boolean): void => {
    const node = nodes.get(id)
    if (!node) return
    const { url } = node.callFrame
    const mine =
      isOwn ||
      (url.startsWith('chrome-extension://') && url.endsWith('/content.js'))
    if (mine) own.add(id)
    for (const child of node.children ?? []) visit(child, mine)
  }
  const [root] = profile.nodes
  if (root) visit(root.id, false)

  let total = 0
  let stretch = 0
  let longest = 0
  profile.samples?.forEach((id, index) => {
    // The time after a sample belongs to it.
    const spent = (profile.timeDeltas?.[index + 1] ?? 0) / 1000
    stretch = own.has(id) ? stretch + spent : 0
    if (own.has(id)) total += spent
    longest = Math.max(longest, stretch)
  })
  const seconds = (profile.endTime - profile.startTime) / 1e6
  return { perSecond: total / seconds, longest }
}
