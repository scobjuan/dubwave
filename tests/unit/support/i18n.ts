import { vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import en from '../../../public/_locales/en/messages.json'
import es from '../../../public/_locales/es/messages.json'

const CATALOGS: Record<string, Record<string, { message: string }>> = { en, es }

/**
 * Mocks `browser.i18n` with the real catalogs in `public/_locales/`.
 * @param locale UI language to emulate.
 */
export function mockI18n(locale: 'en' | 'es' = 'en'): void {
  const catalog = CATALOGS[locale]!
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation(
    (key: string) => catalog[key]?.message ?? ''
  )
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue(locale)
}
