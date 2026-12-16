/** Host permission pattern that covers every site (ADR 0021). */
export const ALL_SITES = '<all_urls>'

const HOST =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/

/**
 * Checks that a value is a plain lower-case host name (no scheme, port or path).
 * @param value - candidate host
 * @returns true when it can be stored as a site rule
 */
export function isValidHost(value: string): boolean {
  return HOST.test(value)
}

/**
 * Returns the host of a web page, or null for pages Dubwave cannot run on.
 * @param url - page address
 * @returns the lower-case host of an http or https URL
 */
export function hostOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const host = parsed.hostname.toLowerCase()
    return isValidHost(host) ? host : null
  } catch {
    return null
  }
}

/**
 * Normalizes what a user types as a site ("https://Videos.example.com/x" or "videos.example.com").
 * @param input - user input
 * @returns the host, or null when it is not a valid site
 */
export function parseSiteInput(input: string): string | null {
  const value = input.trim().toLowerCase()
  if (!value) return null
  return /^[a-z]+:\/\//.test(value) ? hostOf(value) : hostOf(`https://${value}`)
}

/**
 * Host permission pattern for one site, as requested from the popup.
 * @param host - host name
 * @returns a match pattern for http and https pages of that host
 */
export function siteOrigin(host: string): string {
  return `*://${host}/*`
}

/**
 * Prefix of the host permission Chromium builds hold only to download models (ADR 0039).
 * Chromium reports it as `https://storage.googleapis.com/*`, whatever path the manifest gives.
 */
export const MODEL_HOST = 'https://storage.googleapis.com/'

/**
 * Tells a model download permission apart from a site the user allowed: sites are always
 * `*://host/*`, the model host is an `https://` pattern.
 * @param origin - a granted host permission pattern
 * @returns true for the model host
 */
export function isModelHostPattern(origin: string): boolean {
  return origin.startsWith(MODEL_HOST)
}
