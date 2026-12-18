/** Hosts where the Vimeo player runs: Vimeo's pages and its embed player (ADR 0040). */
export const VIMEO_HOSTS: readonly string[] = [
  'vimeo.com',
  'www.vimeo.com',
  'player.vimeo.com'
]

/** Path of the Vimeo-like fixture pages of the e2e build (`e2e/site/vimeo/`). */
export const FIXTURE_PATH = '/vimeo/'

/** Host of the local fixture server (e2e/support/serve-site.mjs). */
const FIXTURE_HOST = '127.0.0.1'

/** True in the e2e build, where the adapter also serves the fixture pages. */
const IS_E2E = import.meta.env.MODE === 'e2e'

/**
 * True when an address is a Vimeo page or embed (or, in the e2e build, a Vimeo-like fixture page).
 * @param url - address of the frame
 * @param e2e - also accept the fixture pages
 * @returns whether the Vimeo adapter may serve the frame
 */
export function isVimeoUrl(url: URL, e2e = IS_E2E): boolean {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  if (VIMEO_HOSTS.includes(url.hostname)) return true
  return (
    e2e &&
    url.hostname === FIXTURE_HOST &&
    url.pathname.startsWith(FIXTURE_PATH)
  )
}
