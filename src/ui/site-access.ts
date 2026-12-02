import { browser } from 'wxt/browser'

import { ALL_SITES, siteOrigin } from '@/shared/sites'

const SINGLE_SITE = /^\*:\/\/([^/]+)\/\*$/

/**
 * Tells whether the user granted access to every site.
 * @returns true with the `<all_urls>` permission
 */
export function hasAllSites(): Promise<boolean> {
  return browser.permissions.contains({ origins: [ALL_SITES] })
}

/**
 * Tells whether Dubwave may start by itself on a site (single grant or all sites).
 * @param host - site host
 * @returns true when the site is covered
 */
export function hasSite(host: string): Promise<boolean> {
  return browser.permissions.contains({ origins: [siteOrigin(host)] })
}

/**
 * Asks for access to every site. Call it directly from a click handler (user gesture).
 * @returns true when granted
 */
export function requestAllSites(): Promise<boolean> {
  return browser.permissions.request({ origins: [ALL_SITES] })
}

/**
 * Asks for access to one site. Call it directly from a click handler (user gesture).
 * @param host - site host
 * @returns true when granted
 */
export function requestSite(host: string): Promise<boolean> {
  return browser.permissions.request({ origins: [siteOrigin(host)] })
}

/**
 * Removes the access to every site (single-site grants stay).
 * @returns true when removed
 */
export function removeAllSites(): Promise<boolean> {
  return browser.permissions.remove({ origins: [ALL_SITES] })
}

/**
 * Removes the access to one site.
 * @param host - site host
 * @returns true when removed
 */
export function removeSite(host: string): Promise<boolean> {
  return browser.permissions.remove({ origins: [siteOrigin(host)] })
}

/**
 * Lists the sites granted one by one.
 * @returns host names, sorted
 */
export async function grantedSites(): Promise<string[]> {
  const { origins = [] } = await browser.permissions.getAll()
  return origins
    .map((origin) => SINGLE_SITE.exec(origin)?.[1])
    .filter((host): host is string => host !== undefined)
    .sort()
}
