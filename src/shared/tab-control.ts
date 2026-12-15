import { browser } from 'wxt/browser'

import { pageScriptsFor } from '@/adapters/page-scripts'
import { aggregateStatus, type TabStatus } from '@/shared/frame-api'

/** Built content script, as emitted by WXT for `entrypoints/content.ts`. */
export const CONTENT_SCRIPT_FILE = '/content-scripts/content.js'

const NOT_INJECTED: TabStatus = { injected: false, videos: 0, active: false }

/**
 * Runs a function in the frames of a tab that the extension can reach: all frames first, and the
 * top frame alone when the browser refuses some frames (with `activeTab`, only the top frame and
 * its same-origin frames are reachable).
 */
async function inFrames(
  inject: (allFrames: boolean) => Promise<{ result?: unknown }[]>
): Promise<unknown[]> {
  try {
    return (await inject(true)).map((entry) => entry.result)
  } catch {
    return (await inject(false)).map((entry) => entry.result)
  }
}

/**
 * Reads the Dubwave state of every reachable frame of a tab.
 * @param tabId - tab
 * @returns the aggregated state; `injected` is false when Dubwave is not running there
 */
export async function readTabStatus(tabId: number): Promise<TabStatus> {
  try {
    const results = await inFrames((allFrames) =>
      browser.scripting.executeScript({
        target: { tabId, allFrames },
        func: () => globalThis.__dubwave?.status() ?? null
      })
    )
    return aggregateStatus(results)
  } catch {
    return NOT_INJECTED
  }
}

/**
 * Makes sure the content script runs in the tab, injecting it when needed (ADR 0021).
 * @param tabId - tab
 * @returns the state after injection
 */
export async function ensureInjected(tabId: number): Promise<TabStatus> {
  const status = await readTabStatus(tabId)
  if (status.injected) return status
  try {
    // An adapter's page script goes first, in the page's own world (ADR 0033).
    const tab = await browser.tabs.get(tabId).catch(() => null)
    const pageFiles = pageScriptsFor(tab?.url)
    if (pageFiles.length > 0)
      await browser.scripting
        .executeScript({
          target: { tabId },
          files: pageFiles,
          world: 'MAIN'
        })
        .catch(() => undefined)
    await inFrames((allFrames) =>
      browser.scripting.executeScript({
        target: { tabId, allFrames },
        files: [CONTENT_SCRIPT_FILE]
      })
    )
  } catch {
    return NOT_INJECTED
  }
  return readTabStatus(tabId)
}

/**
 * Turns Dubwave on or off in every reachable frame of a tab.
 * @param tabId - tab
 * @param active - new state
 * @returns the state afterwards
 */
export async function setTabActive(
  tabId: number,
  active: boolean
): Promise<TabStatus> {
  const status = await ensureInjected(tabId)
  if (!status.injected) return status
  await inFrames((allFrames) =>
    browser.scripting.executeScript({
      target: { tabId, allFrames },
      func: (on: boolean) => {
        globalThis.__dubwave?.setActive(on)
      },
      args: [active]
    })
  )
  return readTabStatus(tabId)
}

/**
 * Flips the state of a tab (keyboard shortcut).
 * @param tabId - tab
 * @returns the state afterwards
 */
export async function toggleTab(tabId: number): Promise<TabStatus> {
  const status = await ensureInjected(tabId)
  return status.injected ? setTabActive(tabId, !status.active) : status
}
