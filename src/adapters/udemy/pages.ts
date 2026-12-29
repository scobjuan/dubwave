/** Hosts where the Udemy player runs (ADR 0044). */
export const UDEMY_HOSTS: readonly string[] = ['www.udemy.com']

/** Path of the Udemy-like fixture pages of the e2e build (`e2e/site/udemy/`). */
export const FIXTURE_PATH = '/udemy/'

/** Host of the local fixture server (e2e/support/serve-site.mjs). */
const FIXTURE_HOST = '127.0.0.1'

/** Udemy's content servers, where the caption files are. */
const FILE_HOST = /^[a-z0-9-]+\.udemycdn\.com$/

/** True in the e2e build, where the adapter also serves the fixture pages. */
const IS_E2E = import.meta.env.MODE === 'e2e'

/**
 * Match patterns of the Udemy pages, for the page script registration.
 * @param e2e - also cover the fixture pages
 * @returns the patterns
 */
export function udemyPatterns(e2e = IS_E2E): string[] {
  const patterns = UDEMY_HOSTS.map((host) => `*://${host}/*`)
  return e2e
    ? [...patterns, `http://${FIXTURE_HOST}${FIXTURE_PATH}*`]
    : patterns
}

/**
 * True when an address is a Udemy page (or, in the e2e build, a Udemy-like fixture page).
 * @param url - page address
 * @param e2e - also accept the fixture pages
 * @returns whether the Udemy adapter serves the page
 */
export function isUdemyUrl(url: URL, e2e = IS_E2E): boolean {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  if (UDEMY_HOSTS.includes(url.hostname)) return true
  return (
    e2e &&
    url.hostname === FIXTURE_HOST &&
    url.pathname.startsWith(FIXTURE_PATH)
  )
}

/**
 * True when an address is a caption file on Udemy's content servers (or, in the e2e build, on
 * the fixture server).
 * @param value - candidate address
 * @param e2e - also accept the fixture files
 * @returns whether Dubwave may load it
 */
export function isCaptionFile(value: string, e2e = IS_E2E): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  if (!url.pathname.endsWith('.vtt')) return false
  if (url.protocol === 'https:' && FILE_HOST.test(url.hostname)) return true
  return e2e && url.hostname === FIXTURE_HOST
}
