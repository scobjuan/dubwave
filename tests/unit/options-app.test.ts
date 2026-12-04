import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/shared/settings'
import OptionsApp from '@/ui/options/OptionsApp.vue'
import * as siteAccess from '@/ui/site-access'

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
})
