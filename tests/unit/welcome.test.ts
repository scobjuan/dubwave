import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { welcome } from '@/background/welcome'
import { loadSettings, saveSettings } from '@/shared/settings'
import * as siteAccess from '@/ui/site-access'
import * as picker from '@/ui/voice-picker'
import WelcomeApp from '@/ui/welcome/WelcomeApp.vue'

import { mockI18n } from './support/i18n'

describe('welcome', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('opens the page after an install only', async () => {
    vi.spyOn(fakeBrowser.runtime, 'getURL').mockReturnValue('ext://welcome')
    const create = vi
      .spyOn(fakeBrowser.tabs, 'create')
      .mockResolvedValue({} as never)
    await welcome('update')
    await welcome('install', true)
    expect(create).not.toHaveBeenCalled()
    await welcome('install')
    expect(create).toHaveBeenCalledExactlyOnceWith({ url: 'ext://welcome' })
    vi.restoreAllMocks()
  })
})

describe('WelcomeApp', () => {
  let granted: boolean

  beforeEach(() => {
    fakeBrowser.reset()
    granted = false
    vi.spyOn(siteAccess, 'hasAllSites').mockImplementation(async () => granted)
    vi.spyOn(siteAccess, 'requestAllSites').mockImplementation(
      async () => granted
    )
    vi.spyOn(fakeBrowser.commands, 'getAll').mockResolvedValue([
      { name: 'toggle-dubwave', shortcut: 'Alt+Shift+U' }
    ] as never)
    vi.spyOn(picker, 'loadVoiceGroups').mockResolvedValue([
      {
        name: 'Ana',
        choices: [
          { variant: null, voice: { id: 'ana', name: 'Ana', lang: 'es' } }
        ]
      },
      {
        name: 'Luis',
        choices: [
          { variant: null, voice: { id: 'luis', name: 'Luis', lang: 'es' } }
        ]
      }
    ] as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  const open = async (
    locale: 'en' | 'es' = 'en',
    uiLanguage: string = locale
  ) => {
    mockI18n(locale)
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue(uiLanguage)
    const wrapper = mount(WelcomeApp, { attachTo: document.body })
    await flushPromises()
    const click = async (text: string) => {
      const found = wrapper.findAll('button').find((b) => b.text() === text)
      if (!found) throw new Error(`no button ${text}`)
      await found.trigger('click')
      await flushPromises()
    }
    const checked = () =>
      wrapper
        .findAll<HTMLInputElement>('input')
        .find((input) => input.element.checked)?.element.value
    return { wrapper, click, checked }
  }

  it('walks through the steps and back, moving the focus to each heading', async () => {
    const { wrapper, click } = await open()
    const at = (step: string, title: string) => {
      expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe(step)
      expect(wrapper.get('h1').text()).toBe(title)
    }
    at('Step 1 of 3', 'Watch any video in your language')
    await click('Get started')
    at('Step 2 of 3', 'Which language do you want to hear?')
    expect(document.activeElement).toBe(wrapper.get('h1').element)
    await click('Continue')
    at('Step 3 of 3', 'You are ready')
    await click('Back')
    await click('Back')
    at('Step 1 of 3', 'Watch any video in your language')
  })

  it('starts on the browser language and saves the language and voice', async () => {
    const { wrapper, click, checked } = await open('es', 'es-MX')
    await click('Empezar')
    expect(checked()).toBe('es')
    expect(wrapper.findAll('label')[0]?.text()).toContain(
      'Idioma del navegador'
    )
    expect(wrapper.findAll('label')[1]?.text()).toContain(
      'Para videos en español'
    )
    await wrapper.get('select').setValue('1')
    await flushPromises()
    expect((await loadSettings()).voices).toEqual({ es: 'luis' })
    await wrapper.get('input[value="en"]').setValue(true)
    await flushPromises()
    expect((await loadSettings()).targetLanguage).toBe('en')
    await wrapper.get('input[value="es"]').setValue(true)
    await flushPromises()
    expect((await loadSettings()).targetLanguage).toBe('auto')
  })

  it('saves the language it shows when the browser language is not available', async () => {
    const { wrapper, click, checked } = await open('en', 'fr')
    await click('Get started')
    expect(wrapper.text()).toContain('Dubwave translates into')
    expect(checked()).toBe('en')
    expect((await loadSettings()).targetLanguage).toBe('auto')
    await click('Continue')
    expect((await loadSettings()).targetLanguage).toBe('en')
  })

  it('keeps a language chosen before', async () => {
    await saveSettings({ ...(await loadSettings()), targetLanguage: 'es' })
    const { click, checked } = await open('en')
    await click('Get started')
    expect(checked()).toBe('es')
  })

  it('offers access to all sites and changes the instructions once granted', async () => {
    const { wrapper, click } = await open()
    await click('Get started')
    await click('Continue')
    expect(wrapper.text()).toContain('Click the Dubwave icon in the browser')
    expect(wrapper.text()).toContain('Or press Alt+Shift+U')
    await click('Allow on all sites')
    expect(wrapper.text()).toContain('Click the Dubwave icon in the browser')
    granted = true
    await click('Allow on all sites')
    expect(wrapper.text()).toContain('Click the Dubwave button on the video.')
    expect(wrapper.text()).not.toContain('Allow on all sites')
    expect(document.activeElement?.textContent).toContain('on every site')
  })

  it('leaves out a shortcut that is not set, and closes its tab when done', async () => {
    vi.spyOn(fakeBrowser.commands, 'getAll').mockResolvedValue([] as never)
    const current = vi
      .spyOn(fakeBrowser.tabs, 'getCurrent')
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue({ id: 7 } as never)
    const remove = vi.spyOn(fakeBrowser.tabs, 'remove').mockResolvedValue()
    const { wrapper, click } = await open()
    await click('Get started')
    await click('Continue')
    expect(wrapper.text()).not.toContain('Or press')
    await click('Done')
    expect(remove).not.toHaveBeenCalled()
    await click('Done')
    expect(current).toHaveBeenCalledTimes(2)
    expect(remove).toHaveBeenCalledWith(7)
  })
})
