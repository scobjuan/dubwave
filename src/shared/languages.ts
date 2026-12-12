/** Languages Dubwave translates into (ADR 0011: English and Spanish first). */
export const TARGET_LANGUAGES = ['en', 'es'] as const

/** Setting value that follows the browser language (ADR 0011 default). */
export const AUTO_TARGET = 'auto'

/** One of the languages Dubwave translates into. */
export type TargetLanguage = (typeof TARGET_LANGUAGES)[number]

/** A target language setting: the browser language or one of {@link TARGET_LANGUAGES}. */
export type TargetSetting = typeof AUTO_TARGET | TargetLanguage

const PRIMARY = /^([a-z]{2,3})(?:[-_][A-Za-z0-9]{1,8})*$/

/**
 * Primary language of a BCP 47 tag: "es-419" and "es_ES" give "es".
 * @param tag - language tag, possibly from a page (untrusted)
 * @returns the lowercase primary language, or null for an empty or malformed tag
 */
export function primaryLanguage(tag: string): string | null {
  const match = PRIMARY.exec(tag.trim().toLowerCase())
  return match?.[1] ?? null
}

/**
 * The language to translate into.
 * @param setting - target language setting
 * @param uiLanguage - browser interface language
 * @returns a primary language tag, or null when it cannot be told
 */
export function resolveTarget(
  setting: TargetSetting,
  uiLanguage: string
): string | null {
  return setting === AUTO_TARGET ? primaryLanguage(uiLanguage) : setting
}

/**
 * Tells whether a tag is one of the languages Dubwave translates into.
 * @param tag - primary language tag, or null
 * @returns true for a member of {@link TARGET_LANGUAGES}
 */
export function isTargetLanguage(tag: string | null): tag is TargetLanguage {
  return TARGET_LANGUAGES.includes(tag as TargetLanguage)
}

/**
 * Name of a language as it reads inside a sentence ("japonés" in Spanish, "Japanese" in English).
 * @param tag - language to name
 * @param displayLanguage - language of the name (the browser interface language)
 * @returns the name, or the tag itself when the browser does not know it
 */
export function languageNameInText(
  tag: string,
  displayLanguage: string
): string {
  try {
    return (
      new Intl.DisplayNames([displayLanguage], { type: 'language' }).of(tag) ??
      tag
    )
  } catch {
    return tag
  }
}

/**
 * Name of a language, written in another language, with a capital first letter.
 * @param tag - language to name
 * @param displayLanguage - language of the name (the browser interface language)
 * @returns the name, or the tag itself when the browser does not know it
 */
export function languageName(tag: string, displayLanguage: string): string {
  const name = languageNameInText(tag, displayLanguage)
  try {
    return name.charAt(0).toLocaleUpperCase(displayLanguage) + name.slice(1)
  } catch {
    return name
  }
}

/**
 * The languages Dubwave translates, as a list inside a sentence ("English and Spanish").
 * @param displayLanguage - language of the names (the browser interface language)
 * @returns the list
 */
export function targetLanguagesInText(displayLanguage: string): string {
  const names = TARGET_LANGUAGES.map((tag) =>
    languageNameInText(tag, displayLanguage)
  )
  try {
    return new Intl.ListFormat(displayLanguage, { type: 'conjunction' }).format(
      names
    )
  } catch {
    return names.join(', ')
  }
}
