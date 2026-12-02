import { browser } from 'wxt/browser'

import { CONTENT_SCRIPT_FILE } from '@/shared/tab-control'

/** Id of the dynamically registered content script. */
export const CONTENT_SCRIPT_ID = 'dubwave-content'

const SITE_PATTERN = /^(\*|https?):\/\/[^/]+\/\*$/

/**
 * Host patterns the user granted (all sites or single sites). Other granted patterns, such as
 * file URLs, are ignored.
 * @returns match patterns for the content script
 */
export async function grantedOrigins(): Promise<string[]> {
  const { origins = [] } = await browser.permissions.getAll()
  return origins.filter(
    (origin) => origin === '<all_urls>' || SITE_PATTERN.test(origin)
  )
}

let queue: Promise<void> = Promise.resolve()

/**
 * Registers the content script for exactly the granted sites, or removes it when none is granted
 * (ADR 0021). Calls are serialized so that concurrent permission events cannot interleave.
 * @returns a promise that settles when the registration matches the permissions
 */
export function syncContentScripts(): Promise<void> {
  queue = queue
    .catch(() => undefined)
    .then(async () => {
      const origins = await grantedOrigins()
      const registered = await browser.scripting.getRegisteredContentScripts({
        ids: [CONTENT_SCRIPT_ID]
      })
      if (registered.length > 0)
        await browser.scripting.unregisterContentScripts({
          ids: [CONTENT_SCRIPT_ID]
        })
      if (origins.length === 0) return
      await browser.scripting.registerContentScripts([
        {
          id: CONTENT_SCRIPT_ID,
          matches: origins,
          js: [CONTENT_SCRIPT_FILE],
          allFrames: true,
          runAt: 'document_idle',
          persistAcrossSessions: true
        }
      ])
    })
  return queue
}
