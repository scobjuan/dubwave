import { vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import en from '../../../public/_locales/en/messages.json'
import es from '../../../public/_locales/es/messages.json'

interface Entry {
  message: string
  placeholders?: Record<string, { content: string }>
}

const CATALOGS = { en, es } as unknown as Record<string, Record<string, Entry>>

/**
 * Resolves `$NAME$` placeholders and their `$1`-style contents like the browser does.
 * @param entry - catalog entry
 * @param substitutions - values passed to `getMessage`
 * @returns the final text
 */
function format(
  entry: Entry,
  substitutions?: string | (string | number)[]
): string {
  const values = (
    substitutions === undefined ? [] : [substitutions].flat()
  ).map(String)
  return entry.message.replace(/\$([A-Za-z0-9_@]+)\$/g, (_, name: string) => {
    const content = entry.placeholders?.[name.toLowerCase()]?.content ?? ''
    return content.replace(
      /\$(\d)/g,
      (__, index: string) => values[Number(index) - 1] ?? ''
    )
  })
}

/**
 * Mocks `browser.i18n` with the real catalogs in `public/_locales/`.
 * @param locale UI language to emulate.
 */
export function mockI18n(locale: 'en' | 'es' = 'en'): void {
  const catalog = CATALOGS[locale] ?? {}
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation(
    (key: string, substitutions?: string | (string | number)[]) => {
      const entry = catalog[key]
      return entry ? format(entry, substitutions) : ''
    }
  )
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue(locale)
}
