import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/shared/settings'
import * as client from '@/translate/client'
import * as downloadModule from '@/translate/download'
import OptionsApp from '@/ui/options/OptionsApp.vue'
import * as siteAccess from '@/ui/site-access'
import * as picker from '@/ui/voice-picker'

import { mockI18n } from './support/i18n'

const button = (wrapper: ReturnType<typeof mount>, text: string) => {
  const found = wrapper.findAll('button').find((b) => b.text() === text)
  if (!found) throw new Error(`no button ${text}`)
  return found
}

describe('OptionsApp', () => {
  let all: boolean
  let sites: string[]

  beforeEach(() => {
    fakeBrowser.reset()
    mockI18n('en')
    all = false
    sites = ['videos.example.com']
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      version: '1.2.3'
    } as never)
    vi.spyOn(fakeBrowser.commands, 'getAll').mockResolvedValue([
      { name: 'toggle-dubwave', shortcut: '' }
    ] as never)
    vi.spyOn(siteAccess, 'hasAllSites').mockImplementation(async () => all)
    vi.spyOn(siteAccess, 'grantedSites').mockImplementation(async () => sites)
    vi.spyOn(siteAccess, 'hasSite').mockResolvedValue(false)
    vi.spyOn(siteAccess, 'requestAllSites').mockImplementation(
      async () => (all = true)
    )
    vi.spyOn(siteAccess, 'removeAllSites').mockImplementation(
      async () => !(all = false)
    )
    vi.spyOn(siteAccess, 'requestSite').mockResolvedValue(true)
    vi.spyOn(siteAccess, 'removeSite').mockImplementation(async () => {
      sites = []
      return true
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const open = async () => {
    const wrapper = mount(OptionsApp)
    await flushPromises()
    return wrapper
  }

  it('shows the localized heading, the version and the missing shortcut', async () => {
    mockI18n('es')
    const wrapper = await open()
    expect(wrapper.get('h1').text()).toBe('Configuración de Dubwave')
    expect(wrapper.text()).toContain('Versión 1.2.3')
    expect(wrapper.get('kbd').text()).toBe('Sin asignar')
  })

  it('saves subtitle settings from every control', async () => {
    const wrapper = await open()
    await button(wrapper, 'Translation only').trigger('click')
    await button(wrapper, 'Large').trigger('click')
    await wrapper.get('input[type="range"]').setValue('40')
    await wrapper.findAll('select')[0]?.setValue('cyan')
    await wrapper.findAll('select')[1]?.setValue('top')
    await wrapper.get('[aria-labelledby="dw-button-label"]').trigger('click')
    await flushPromises()
    const saved = await loadSettings()
    expect(saved.subtitles).toEqual({
      show: 'translation',
      size: 'l',
      color: 'cyan',
      background: 40,
      position: 'top'
    })
    expect(saved.floatingButton).toBe(false)
    expect(wrapper.find('.dw-preview__original').exists()).toBe(false)
    expect(wrapper.get('.dw-preview__box').classes()).toContain(
      'dw-preview__box--top'
    )
  })

  it('offers the browser language first and saves the target language', async () => {
    const wrapper = await open()
    const select = wrapper.get('#translation select')
    expect(select.findAll('option').map((option) => option.text())).toEqual([
      'English (browser language)',
      'Spanish'
    ])
    await select.setValue('es')
    await flushPromises()
    expect((await loadSettings()).targetLanguage).toBe('es')
    await select.setValue('auto')
    await flushPromises()
    expect((await loadSettings()).targetLanguage).toBe('auto')
  })

  it('keeps a saved target that matches the browser language in the list', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, targetLanguage: 'en' })
    const wrapper = await open()
    expect(
      wrapper
        .get('#translation select')
        .findAll('option')
        .map((o) => o.text())
    ).toEqual(['English (browser language)', 'English', 'Spanish'])
  })

  it('picks the voice of the target language and keeps one per language', async () => {
    const voices = vi.fn(async (language: string) =>
      ['English (America)', 'Spanish (Spain)']
        .filter((name) => name.startsWith(language === 'es' ? 'S' : 'E'))
        .flatMap((name) => [name, `${name}+Max`])
        .map((name) => ({
          id: `id:${name}`,
          name,
          lang: language,
          isDefault: false
        }))
    )
    vi.spyOn(picker, 'pageSpeechEngine').mockReturnValue({
      id: 'fake',
      voices,
      speak: vi.fn(async () => 1),
      cancel: vi.fn()
    })
    vi.spyOn(picker, 'voiceSample').mockResolvedValue('Hello.')
    const wrapper = await open()
    expect(wrapper.get('#voice').text()).toContain('English voice')
    expect(wrapper.get('#voice').text()).toContain(
      'The voice speeds up to 1.5x to fit each line.'
    )
    await wrapper
      .findAll('#voice select')[1]
      ?.setValue('id:English (America)+Max')
    await flushPromises()
    expect((await loadSettings()).voices).toEqual({
      en: 'id:English (America)+Max'
    })

    await wrapper.get('#translation select').setValue('es')
    await flushPromises()
    expect(wrapper.get('#voice').text()).toContain('Spanish voice')
    await wrapper
      .findAll('#voice select')[1]
      ?.setValue('id:Spanish (Spain)+Max')
    await flushPromises()
    expect((await loadSettings()).voices).toEqual({
      en: 'id:English (America)+Max',
      es: 'id:Spanish (Spain)+Max'
    })
    expect(wrapper.get('#voice button').text()).toBe('Test voice')
  })

  it('saves the original volume while dubbing', async () => {
    const wrapper = await open()
    expect(wrapper.get('#voice').text()).toContain(
      'Original volume while dubbing15%'
    )
    await wrapper.get('#voice input[type="range"]').setValue('0')
    await flushPromises()
    expect((await loadSettings()).duckLevel).toBe(0)
    expect(wrapper.get('#voice').text()).toContain('0%')
  })

  it('lists the dubbed languages when the browser language has no voice setting', async () => {
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('fr')
    const wrapper = await open()
    expect(wrapper.get('#voice').text()).toContain(
      'Voices are available for: anglais et espagnol.'
    )
    expect(wrapper.find('#voice select').exists()).toBe(false)
  })

  it('saves the theme and the screen reader option', async () => {
    const wrapper = await open()
    await button(wrapper, 'Light').trigger('click')
    await wrapper.get('[aria-labelledby="dw-announce-label"]').trigger('click')
    await flushPromises()
    expect(await loadSettings()).toMatchObject({
      theme: 'light',
      announce: true
    })
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('grants and removes access to all sites and to single sites', async () => {
    const wrapper = await open()
    expect(wrapper.text()).toContain('only on the sites you allow')
    await button(wrapper, 'Allow on all sites').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('on every site')
    await button(wrapper, 'Remove access to all sites').trigger('click')
    await flushPromises()
    expect(siteAccess.removeAllSites).toHaveBeenCalled()
    await wrapper
      .get('[aria-label="Remove videos.example.com"]')
      .trigger('click')
    await flushPromises()
    expect(siteAccess.removeSite).toHaveBeenCalledWith('videos.example.com')
    expect(wrapper.text()).toContain('No sites yet.')
  })

  it('keeps the keyboard focus in the section after removing a site', async () => {
    const wrapper = mount(OptionsApp, { attachTo: document.body })
    await flushPromises()
    const remove = wrapper.get<HTMLElement>(
      '[aria-label="Remove videos.example.com"]'
    )
    remove.element.focus()
    await remove.trigger('click')
    await flushPromises()
    expect(document.activeElement?.id).toBe('dw-sites-title')
    wrapper.unmount()
  })

  it('adds and removes always-on sites, asking for access first', async () => {
    const wrapper = await open()
    const input = wrapper.get('#dw-new-site')
    await input.setValue('not a site!')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Enter a site such as videos.example.com.'
    )
    expect(input.attributes('aria-invalid')).toBe('true')

    await input.setValue('https://Learn.example.org/course')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(siteAccess.requestSite).toHaveBeenCalledWith('learn.example.org')
    expect((await loadSettings()).alwaysOnSites).toEqual([
      'learn.example.org'
    ] as never)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    vi.mocked(siteAccess.requestSite).mockResolvedValue(false)
    await input.setValue('other.example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect((await loadSettings()).alwaysOnSites).toEqual(['learn.example.org'])

    await wrapper
      .get('[aria-label="Remove learn.example.org"]')
      .trigger('click')
    await flushPromises()
    expect((await loadSettings()).alwaysOnSites).toEqual([])
  })

  it('opens the shortcut settings of the browser', async () => {
    const create = vi
      .spyOn(fakeBrowser.tabs, 'create')
      .mockResolvedValue({} as never)
    const wrapper = await open()
    await button(wrapper, 'Change shortcut').trigger('click')
    expect(create).toHaveBeenCalledWith({
      url: 'chrome://extensions/shortcuts'
    })
    const openShortcuts = vi.fn().mockResolvedValue(undefined)
    Object.assign(fakeBrowser.commands, { openShortcutSettings: openShortcuts })
    await button(wrapper, 'Change shortcut').trigger('click')
    expect(openShortcuts).toHaveBeenCalledOnce()
    delete (fakeBrowser.commands as { openShortcutSettings?: unknown })
      .openShortcutSettings
  })

  it('opens and closes the sections menu', async () => {
    const wrapper = mount(OptionsApp, { attachTo: document.body })
    await flushPromises()
    const menu = wrapper.get('[aria-controls="dw-nav-list"]')
    expect(menu.attributes('aria-label')).toBe('Sections menu')
    expect(menu.attributes('aria-expanded')).toBe('false')
    await menu.trigger('click')
    expect(menu.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('#dw-nav-list').classes()).toContain(
      'dw-options__nav-list--open'
    )
    await wrapper.findAll('.dw-options__nav-link')[1]?.trigger('click')
    expect(menu.attributes('aria-expanded')).toBe('false')
    await menu.trigger('click')
    await wrapper.get('nav').trigger('keydown', { key: 'Escape' })
    expect(menu.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(menu.element)
    wrapper.unmount()
  })

  it('reflects settings saved elsewhere', async () => {
    const wrapper = await open()
    await saveSettings({
      ...DEFAULT_SETTINGS,
      alwaysOnSites: ['x.example.com']
    })
    await flushPromises()
    expect(wrapper.text()).toContain('x.example.com')
  })

  describe('language pairs and storage', () => {
    let lines: number

    beforeEach(() => {
      lines = 1240
      vi.spyOn(client, 'askAvailability').mockImplementation((pair) =>
        Promise.resolve(
          pair.source === 'en'
            ? { ok: true, availability: 'available' }
            : {
                ok: true,
                availability: 'downloadable',
                download: { where: 'host', bytes: 26_000_000 }
              }
        )
      )
      vi.spyOn(client, 'askStorage').mockImplementation((action) => {
        if (action.action === 'clear') lines = 0
        return Promise.resolve({
          ok: true,
          info: { lines, bytes: 200_000, models: [] }
        })
      })
    })

    it('lists the pairs, downloads one and clears the saved translations', async () => {
      const download = vi
        .spyOn(downloadModule, 'downloadByPlan')
        .mockReturnValue(new Promise(() => undefined))
      const wrapper = await open()
      const text = wrapper.text()
      expect(text).toContain('English → Spanish')
      expect(text).toContain('Built-in browser translator')
      expect(text).toContain('Local model, 26 MB to download')
      expect(text).toContain('1,240 lines, about 0.2 MB.')
      await wrapper
        .get('[aria-label="Download Spanish → English"]')
        .trigger('click')
      expect(download).toHaveBeenCalled()
      expect(
        wrapper.get('[role="progressbar"]').attributes('aria-valuenow')
      ).toBe('0')
      await wrapper
        .get('[aria-label="Cancel the Spanish → English download"]')
        .trigger('click')
      await button(wrapper, 'Clear').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('No saved translations.')
      expect(button(wrapper, 'Clear').attributes('disabled')).toBeDefined()
    })

    it('removes a stored local model', async () => {
      vi.spyOn(client, 'askAvailability').mockResolvedValue({
        ok: true,
        availability: 'available'
      })
      const storage = vi.spyOn(client, 'askStorage').mockResolvedValue({
        ok: true,
        info: {
          lines: 0,
          bytes: 0,
          models: [{ pair: { source: 'es', target: 'en' }, bytes: 26_000_000 }]
        }
      })
      const wrapper = await open()
      expect(wrapper.text()).toContain(
        'Local model, 26 MB, stored on this device'
      )
      await wrapper
        .get('[aria-label="Remove the Spanish → English model"]')
        .trigger('click')
      await flushPromises()
      expect(storage).toHaveBeenCalledWith({
        action: 'remove',
        pair: { source: 'es', target: 'en' }
      })
    })

    it('says when the storage cannot be read', async () => {
      vi.spyOn(client, 'askStorage').mockResolvedValue({
        ok: false,
        error: 'failed'
      })
      const wrapper = await open()
      expect(wrapper.text()).toContain(
        'The saved translations could not be read.'
      )
    })
  })
})
