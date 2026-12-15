/** Hosts where the YouTube player runs, embeds included (ADR 0033). */
export const YOUTUBE_HOSTS: readonly string[] = [
  'www.youtube.com',
  'm.youtube.com',
  'www.youtube-nocookie.com'
]

/** Path of the YouTube-like fixture pages of the e2e build (`e2e/site/youtube/`). */
export const FIXTURE_PATH = '/youtube/'

/** Host of the local fixture server (e2e/support/serve-site.mjs). */
const FIXTURE_HOST = '127.0.0.1'

/** True in the e2e build, where the adapter also serves the fixture pages. */
export const IS_E2E = import.meta.env.MODE === 'e2e'

/**
 * Match patterns of the YouTube pages, for the page script registration.
 * @param e2e - also cover the fixture pages
 * @returns the patterns
 */
export function youtubePatterns(e2e = IS_E2E): string[] {
  const patterns = YOUTUBE_HOSTS.map((host) => `*://${host}/*`)
  return e2e
    ? [...patterns, `http://${FIXTURE_HOST}${FIXTURE_PATH}*`]
    : patterns
}

/**
 * True when an address is a YouTube page (or, in the e2e build, a YouTube-like fixture page).
 * @param url - page address
 * @param e2e - also accept the fixture pages
 * @returns whether the YouTube adapter serves the page
 */
export function isYoutubeUrl(url: URL, e2e = IS_E2E): boolean {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  if (YOUTUBE_HOSTS.includes(url.hostname)) return true
  return (
    e2e &&
    url.hostname === FIXTURE_HOST &&
    url.pathname.startsWith(FIXTURE_PATH)
  )
}
