import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { localizePage, t } from '@/shared/i18n'

import { mockI18n } from './support/i18n'

describe('t', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the message of the UI language', () => {
    mockI18n('es')
    expect(t('openSettings')).toBe('Configuración')
  })

  it('passes substitutions to the browser', () => {
    const getMessage = vi
      .spyOn(fakeBrowser.i18n, 'getMessage')
      .mockReturnValue('text')
    t('extName', ['a'])
    expect(getMessage).toHaveBeenCalledWith('extName', ['a'])
  })

  it('falls back to the key when the message is missing', () => {
    vi.spyOn(fakeBrowser.i18n, 'getMessage').mockReturnValue('')
    expect(t('extName')).toBe('extName')
  })
})

describe('localizePage', () => {
  it('sets the document language and title', () => {
    mockI18n('es')
    localizePage(document, 'optionsTitle')
    expect(document.documentElement.lang).toBe('es')
    expect(document.title).toBe('Configuración de Dubwave')
  })
})
