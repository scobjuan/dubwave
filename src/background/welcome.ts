import { browser } from 'wxt/browser'

/** The welcome page of the extension. */
export const WELCOME_PAGE = '/welcome.html'

/**
 * Opens the welcome page once, right after the user installs Dubwave (not on updates).
 * @param reason - why the browser fired `runtime.onInstalled`
 * @param e2e - e2e build: every test starts from a fresh install and must keep its own tab in front
 * @returns a promise that settles when the tab is open, or at once when there is nothing to open
 */
export async function welcome(
  reason: string,
  e2e = import.meta.env.MODE === 'e2e'
): Promise<void> {
  if (reason !== 'install' || e2e) return
  await browser.tabs.create({ url: browser.runtime.getURL(WELCOME_PAGE) })
}
