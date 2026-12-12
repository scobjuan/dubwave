import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { loadSettings } from '@/shared/settings'
import * as tabControl from '@/shared/tab-control'
import PopupApp from '@/ui/popup/PopupApp.vue'
import * as siteAccess from '@/ui/site-access'
import * as picker from '@/ui/voice-picker'

import { mockI18n } from './support/i18n'

const tab = (url: string | undefined) => [{ id: 9, url }] as never

/** Fires `runtime.onMessage` as if the content script of a tab had sent the message. */
const notify = async (message: unknown, tabId: number): Promise<void> => {
  const results: unknown = fakeBrowser.runtime.onMessage.trigger(
    message,
    { tab: { id: tabId } } as never,
    () => undefined
  )
  await Promise.all([results].flat())
}

describe('PopupApp', () => {
  let access: boolean

  beforeEach(() => {
    fakeBrowser.reset()
    mockI18n('en')
    access = false
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue(
      tab('https://videos.example.com/watch')
    )
    vi.spyOn(fakeBrowser.commands, 'getAll').mockResolvedValue([
      { name: 'toggle-dubwave', shortcut: 'Alt+Shift+U' }
    ] as never)
    vi.spyOn(tabControl, 'ensureInjected').mockResolvedValue({
      injected: true,
      videos: 2,
      active: false
    })
    vi.spyOn(tabControl, 'setTabActive').mockImplementation(
      async (_, active) => ({
        injected: true,
        videos: 2,
        active
      })
    )
    vi.spyOn(siteAccess, 'hasSite').mockImplementation(async () => access)
    vi.spyOn(siteAccess, 'hasAllSites').mockResolvedValue(false)
    vi.spyOn(siteAccess, 'requestSite').mockResolvedValue(true)
    vi.spyOn(siteAccess, 'requestAllSites').mockResolvedValue(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const open = async () => {
    const wrapper = mount(PopupApp)
    await flushPromises()
    return wrapper
  }

  it('shows the tab state, the shortcut and turns the tab on', async () => {
    const wrapper = await open()
    expect(wrapper.get('h1').text()).toBe('Dubwave')
    expect(wrapper.text()).toContain('Off on this tab')
    expect(wrapper.text()).toContain('Videos on this tab: 2')
    expect(wrapper.get('kbd').text()).toBe('Alt+Shift+U')
    await wrapper.get('[aria-label="Dubwave on this tab"]').trigger('click')
    await flushPromises()
    expect(tabControl.setTabActive).toHaveBeenCalledWith(9, true)
    expect(wrapper.text()).toContain('Subtitles on')
  })

  it('follows changes made in its tab while it is open', async () => {
    const read = vi
      .spyOn(tabControl, 'readTabStatus')
      .mockResolvedValue({ injected: true, videos: 2, active: true })
    const wrapper = await open()
    expect(wrapper.text()).toContain('Off on this tab')
    await notify({ type: 'dubwave:frame-changed' }, 4)
    await notify({ type: 'other' }, 9)
    await flushPromises()
    expect(read).not.toHaveBeenCalled()
    await notify({ type: 'dubwave:frame-changed' }, 9)
    await flushPromises()
    expect(read).toHaveBeenCalledWith(9)
    expect(wrapper.text()).toContain('Subtitles on')
    wrapper.unmount()
    await notify({ type: 'dubwave:frame-changed' }, 9)
    expect(read).toHaveBeenCalledOnce()
  })

  it('offers site access until it is granted', async () => {
    const wrapper = await open()
    expect(wrapper.text()).toContain(
      'Start Dubwave by itself on videos.example.com'
    )
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Allow on all sites')
      ?.trigger('click')
    await flushPromises()
    expect(siteAccess.requestAllSites).toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Start Dubwave by itself')

    access = false
    const again = await open()
    await again
      .findAll('button')
      .find((b) => b.text() === 'Allow on this site')
      ?.trigger('click')
    await flushPromises()
    expect(siteAccess.requestSite).toHaveBeenCalledWith('videos.example.com')
  })

  it('asks for access before making a site always on', async () => {
    const wrapper = await open()
    await wrapper.get('[aria-labelledby="dw-always-label"]').trigger('click')
    await flushPromises()
    expect(siteAccess.requestSite).toHaveBeenCalledWith('videos.example.com')
    expect((await loadSettings()).alwaysOnSites).toEqual([
      'videos.example.com'
    ] as never)
    expect(tabControl.setTabActive).toHaveBeenCalledWith(9, true)

    await wrapper.get('[aria-labelledby="dw-always-label"]').trigger('click')
    await flushPromises()
    expect((await loadSettings()).alwaysOnSites).toEqual([])
  })

  it('does nothing more when access is refused', async () => {
    vi.mocked(siteAccess.requestSite).mockResolvedValue(false)
    const wrapper = await open()
    await wrapper.get('[aria-labelledby="dw-always-label"]').trigger('click')
    await flushPromises()
    expect((await loadSettings()).alwaysOnSites).toEqual([])
  })

  it('explains pages where it cannot run', async () => {
    vi.mocked(fakeBrowser.tabs.query).mockResolvedValue(
      tab('chrome://extensions')
    )
    vi.mocked(fakeBrowser.commands.getAll).mockResolvedValue([] as never)
    const wrapper = await open()
    expect(wrapper.text()).toContain('Dubwave works on web pages with video.')
    expect(wrapper.find('kbd').exists()).toBe(false)
    expect(tabControl.ensureInjected).not.toHaveBeenCalled()
  })

  it('tells when there is no video or the page refused the script', async () => {
    vi.mocked(tabControl.ensureInjected).mockResolvedValueOnce({
      injected: true,
      videos: 0,
      active: false
    })
    expect((await open()).text()).toContain('No video found on this tab yet.')
    vi.mocked(tabControl.ensureInjected).mockResolvedValueOnce({
      injected: false,
      videos: 0,
      active: false
    })
    const refused = await open()
    expect(refused.text()).toContain('Dubwave cannot run on this page.')
    expect(refused.find('[aria-label="Dubwave on this tab"]').exists()).toBe(
      false
    )
  })

  it('saves the mode and the voice, hiding the voice for subtitles only', async () => {
    vi.spyOn(picker, 'pageSpeechEngine').mockReturnValue({
      id: 'fake',
      voices: vi.fn(async () =>
        ['English (America)', 'English (Great Britain)'].map((name) => ({
          id: `id:${name}`,
          name,
          lang: 'en',
          isDefault: false
        }))
      ),
      speak: vi.fn(async () => 1),
      cancel: vi.fn()
    })
    vi.spyOn(picker, 'voiceSample').mockResolvedValue('Hello.')
    const wrapper = await open()
    const mode = wrapper.get('[aria-labelledby="dw-mode-label"]')
    expect(mode.get('[aria-checked="true"]').text()).toBe('Both')
    expect(wrapper.text()).toContain('English voice')
    expect(wrapper.findAll('button').map((b) => b.text())).not.toContain(
      'Test voice'
    )
    await wrapper.get('select').setValue('1')
    await flushPromises()
    expect((await loadSettings()).voices).toEqual({
      en: 'id:English (Great Britain)'
    })

    const option = (text: string) =>
      mode.findAll('button').find((b) => b.text() === text)
    await wrapper.get('input[type="range"]').setValue('30')
    await flushPromises()
    expect((await loadSettings()).duckLevel).toBe(30)

    await option('Subtitles')?.trigger('click')
    await flushPromises()
    expect((await loadSettings()).mode).toBe('subtitles')
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.find('input[type="range"]').exists()).toBe(false)
    await option('Dub')?.trigger('click')
    await flushPromises()
    expect((await loadSettings()).mode).toBe('dub')
    expect(wrapper.find('select').exists()).toBe(true)
  })

  it('opens the settings page', async () => {
    const openPage = vi
      .spyOn(fakeBrowser.runtime, 'openOptionsPage')
      .mockResolvedValue(undefined)
    const wrapper = await open()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Settings')
      ?.trigger('click')
    expect(openPage).toHaveBeenCalledOnce()
  })
})
