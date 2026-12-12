import { describe, expect, it } from 'vitest'

import {
  AUTO_TARGET,
  isTargetLanguage,
  languageName,
  languageNameInText,
  primaryLanguage,
  resolveTarget,
  TARGET_LANGUAGES,
  targetLanguagesInText
} from '@/shared/languages'

describe('languages', () => {
  it('starts with English and Spanish as target languages', () => {
    expect(TARGET_LANGUAGES).toEqual(['en', 'es'])
  })

  it('tells the target languages apart from other tags', () => {
    expect(isTargetLanguage('en')).toBe(true)
    expect(isTargetLanguage('es')).toBe(true)
    for (const other of ['fr', 'es-419', '', null])
      expect(isTargetLanguage(other)).toBe(false)
  })

  it('reduces language tags to their primary language', () => {
    expect(primaryLanguage('es')).toBe('es')
    expect(primaryLanguage('es-419')).toBe('es')
    expect(primaryLanguage(' EN_us ')).toBe('en')
    expect(primaryLanguage('zh-Hant-TW')).toBe('zh')
    for (const bad of ['', 'english', 'e', '12', 'es--x', '<b>'])
      expect(primaryLanguage(bad)).toBeNull()
  })

  it('resolves the target from the setting or the browser language', () => {
    expect(resolveTarget(AUTO_TARGET, 'es-419')).toBe('es')
    expect(resolveTarget(AUTO_TARGET, '')).toBeNull()
    expect(resolveTarget('en', 'es')).toBe('en')
  })

  it('names languages in the interface language with a capital letter', () => {
    expect(languageName('es', 'en')).toBe('Spanish')
    expect(languageName('en', 'es')).toBe('Inglés')
    expect(languageName('es', 'es')).toBe('Español')
    expect(languageName('en', 'not a language!')).toBe('en')
  })
})

describe('language names inside a sentence', () => {
  it('keeps the case of the language and lists the target languages', () => {
    expect(languageNameInText('ja', 'es')).toBe('japonés')
    expect(languageNameInText('ja', 'en')).toBe('Japanese')
    expect(languageNameInText('en', 'not a language!')).toBe('en')
    expect(targetLanguagesInText('en')).toBe('English and Spanish')
    expect(targetLanguagesInText('es')).toBe('inglés y español')
    expect(targetLanguagesInText('not a language!')).toBe('en, es')
  })
})
