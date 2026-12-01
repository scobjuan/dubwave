import { browser } from 'wxt/browser'

import type enMessages from '../../public/_locales/en/messages.json'

/** Key of a user-facing string declared in `public/_locales/en/messages.json`. */
export type MessageKey = keyof typeof enMessages

/**
 * Returns a user-facing string in the browser UI language. Falls back to the key so a
 * missing entry is visible instead of blank.
 * @param key Message key.
 * @param substitutions Values for the `$1`-style placeholders of the message.
 * @returns The translated text.
 */
export function t(key: MessageKey, substitutions?: string | string[]): string {
  const text = browser.i18n.getMessage(key, substitutions)
  return text === '' ? key : text
}

/**
 * Sets the document language and title for an extension page.
 * @param doc Page document.
 * @param titleKey Message key of the page title.
 */
export function localizePage(doc: Document, titleKey: MessageKey): void {
  doc.documentElement.lang = browser.i18n.getUILanguage()
  doc.title = t(titleKey)
}
