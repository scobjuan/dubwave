import { browser } from 'wxt/browser'

import { coveredPatterns, PAGE_SCRIPTS } from '@/adapters/page-scripts'
import { isModelHostPattern } from '@/shared/sites'
import { CONTENT_SCRIPT_FILE } from '@/shared/tab-control'

/** Id of the dynamically registered content script. */
export const CONTENT_SCRIPT_ID = 'dubwave-content'

const SITE_PATTERN = /^(\*|https?):\/\/[^/]+\/\*$/

/**
 * Host patterns the user granted (all sites or single sites). Other granted patterns, such as
 * file URLs or the model host of Chromium builds (ADR 0039), are ignored.
 * @returns match patterns for the content script
 */
export async function grantedOrigins(): Promise<string[]> {
  const { origins = [] } = await browser.permissions.getAll()
  return origins.filter(
    (origin) =>
      origin === '<all_urls>' ||
      (SITE_PATTERN.test(origin) && !isModelHostPattern(origin))
  )
}

let queue: Promise<void> = Promise.resolve()

/**
 * Registers the content script for exactly the granted sites, and the adapters' page scripts for
 * the granted sites they serve, or removes them when none is granted (ADR 0021, ADR 0033). Calls are serialized so that concurrent permission events cannot interleave.
 * @returns a promise that settles when the registration matches the permissions
 */
export function syncContentScripts(): Promise<void> {
  queue = queue
    .catch(() => undefined)
    .then(async () => {
      const origins = await grantedOrigins()
      const ids = [
        CONTENT_SCRIPT_ID,
        ...PAGE_SCRIPTS.map((script) => script.id)
      ]
      const registered = await browser.scripting.getRegisteredContentScripts({
        ids
      })
      if (registered.length > 0)
        await browser.scripting.unregisterContentScripts({
          ids: registered.map((script) => script.id)
        })
      if (origins.length === 0) return
      // Page scripts first: they must be in place before the player downloads captions.
      const pageScripts = PAGE_SCRIPTS.flatMap((script) => {
        const matches = coveredPatterns(script.patterns, origins)
        return matches.length > 0
          ? [
              {
                id: script.id,
                matches,
                js: [script.file],
                world: 'MAIN' as const,
                allFrames: true,
                runAt: 'document_start' as const,
                persistAcrossSessions: true
              }
            ]
          : []
      })
      await browser.scripting.registerContentScripts([
        ...pageScripts,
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
