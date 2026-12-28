import type { ScriptPublicPath } from 'wxt/utils/inject-script'

import { isUdemyUrl, udemyPatterns } from './udemy/pages'
import { isYoutubeUrl, youtubePatterns } from './youtube/pages'

/**
 * A script an adapter runs in the page's own world (ADR 0033): registered for the granted origins
 * among its patterns, and injected with the content script when a click grants the tab.
 */
export interface PageScript {
  /** Registration id. */
  readonly id: string
  /** Built file, as emitted by WXT. */
  readonly file: ScriptPublicPath
  /** Match patterns of the pages it serves. */
  readonly patterns: readonly string[]
  /**
   * @param url - page address
   * @returns whether the script serves the page
   */
  serves(url: URL): boolean
}

/** Page scripts of the site adapters. */
export const PAGE_SCRIPTS: readonly PageScript[] = [
  {
    id: 'dubwave-page-youtube',
    file: '/content-scripts/youtube-page.js',
    patterns: youtubePatterns(),
    serves: (url) => isYoutubeUrl(url)
  },
  {
    id: 'dubwave-page-udemy',
    file: '/content-scripts/udemy-page.js',
    patterns: udemyPatterns(),
    serves: (url) => isUdemyUrl(url)
  }
]

const PATTERN = /^(\*|https?):\/\/([^/]+)(\/.*)$/

/**
 * The part of a page script's patterns that the granted origins cover.
 * @param patterns - the script's match patterns
 * @param granted - granted host patterns (`<all_urls>` or `scheme://host/*`)
 * @returns the patterns to register, narrowed to the granted schemes
 */
export function coveredPatterns(
  patterns: readonly string[],
  granted: readonly string[]
): string[] {
  if (granted.includes('<all_urls>')) return [...patterns]
  const covered = new Set<string>()
  for (const pattern of patterns) {
    const wanted = PATTERN.exec(pattern)
    if (!wanted) continue
    const [, scheme = '', host = '', path = ''] = wanted
    for (const origin of granted) {
      const grant = PATTERN.exec(origin)
      if (!grant) continue
      const [, grantScheme = '', grantHost = ''] = grant
      const hostOk =
        grantHost === '*' ||
        grantHost === host ||
        (grantHost.startsWith('*.') && host.endsWith(grantHost.slice(1)))
      if (!hostOk) continue
      if (grantScheme === '*') covered.add(pattern)
      else if (scheme === '*' || scheme === grantScheme)
        covered.add(`${grantScheme}://${host}${path}`)
    }
  }
  return [...covered]
}

/**
 * Page scripts that serve an address, for injection under `activeTab`.
 * @param url - page address, possibly missing
 * @returns the built files to inject in the page's world
 */
export function pageScriptsFor(url: string | undefined): ScriptPublicPath[] {
  if (!url) return []
  try {
    const parsed = new URL(url)
    return PAGE_SCRIPTS.filter((script) => script.serves(parsed)).map(
      (script) => script.file
    )
  } catch {
    return []
  }
}
