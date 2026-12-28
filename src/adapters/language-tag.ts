const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/

/**
 * True for a valid language tag.
 * @param value - candidate
 * @returns whether it looks like a BCP 47 language tag
 */
export const isLanguageTag = (value: unknown): value is string =>
  typeof value === 'string' && LANGUAGE.test(value)
