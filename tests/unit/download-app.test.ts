import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import * as browserEngine from '@/translate/browser-engine'
import { DOWNLOAD, WINDOW_REPORT } from '@/translate/messages'
import DownloadApp from '@/ui/download/DownloadApp.vue'

import { mockI18n } from './support/i18n'

describe('DownloadApp', () => {
  let finish: (ok: boolean) => void
  let progress: (fraction: number) => void

  beforeEach(() => {
    fakeBrowser.reset()
    mockI18n('en')
    vi.spyOn(browserEngine, 'downloadPair').mockImplementation(
      (_pair, onProgress) =>
        new Promise<void>((resolve, reject) => {
          progress = onProgress
          finish = (ok) => {
            if (ok) resolve()
            else reject(new Error('network'))
          }
        })
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    history.replaceState(null, '', '/')
  })

  const open = async (search: string) => {
    history.replaceState(null, '', `/download.html${search}`)
    const sent = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValue(undefined)
    const wrapper = mount(DownloadApp)
    await flushPromises()
    return { wrapper, sent }
  }

  it('names the pair, downloads from the click and closes when ready', async () => {
    vi.useFakeTimers()
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined)
    const { wrapper, sent } = await open('?from=en&to=es')
    expect(wrapper.find('h1').text()).toBe(
      'English → Spanish needs a one-time download'
    )
    expect(wrapper.text()).toContain('Your browser downloads it once')
    await wrapper.find('button').trigger('click')
    expect(browserEngine.downloadPair).toHaveBeenCalledOnce()
    // Nothing has arrived yet: the bar sweeps and the window says it is starting.
    expect(wrapper.find('.dw-window__progress--sweep').exists()).toBe(true)
    expect(wrapper.text()).toContain('Starting the download')
    progress(0.5)
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Downloading English → Spanish')
    expect(
      wrapper.find('[role="progressbar"]').attributes('aria-valuenow')
    ).toBe('50')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(sent).toHaveBeenLastCalledWith({
      type: WINDOW_REPORT,
      pair: { source: 'en', target: 'es' },
      status: { state: 'downloading', loaded: 500, total: 1000 }
    })
    finish(true)
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Ready. Translating now.')
    vi.runAllTimers()
    expect(close).toHaveBeenCalledOnce()
  })

  it("offers to try again, or Dubwave's own translator, after a failure", async () => {
    const { wrapper, sent } = await open('?from=es&to=en')
    await wrapper.find('button').trigger('click')
    finish(false)
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Download failed')
    expect(wrapper.text()).toContain('Your browser could not download')
    const buttons = wrapper.findAll('button')
    expect(buttons.map((button) => button.text())).toEqual([
      'Try again',
      "Use Dubwave's translator (25 MB)"
    ])
    sent.mockResolvedValue({
      ok: true,
      status: { state: 'downloading', loaded: 5_000_000, total: 25_000_000 }
    } as never)
    await buttons[1]?.trigger('click')
    await flushPromises()
    expect(sent).toHaveBeenCalledWith({
      type: DOWNLOAD,
      action: 'start',
      pair: { source: 'es', target: 'en' }
    })
    expect(wrapper.text()).toContain('5.0 of 25 MB')
    sent.mockResolvedValue({ ok: true, status: { state: 'checking' } } as never)
    await new Promise((resolve) => setTimeout(resolve, 300))
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Checking the model')
    sent.mockRejectedValue(new Error('no background'))
    await new Promise((resolve) => setTimeout(resolve, 300))
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Download failed')
    wrapper.unmount()
  })

  it('offers only to try again for a pair Dubwave has no model of', async () => {
    const { wrapper, sent } = await open('?from=en&to=fr')
    sent.mockRejectedValue(new Error('no background'))
    await wrapper.find('button').trigger('click')
    finish(false)
    await flushPromises()
    expect(wrapper.text()).toContain('Check your connection')
    expect(wrapper.findAll('button').map((button) => button.text())).toEqual([
      'Try again'
    ])
  })

  it('says so when the URL names no pair', async () => {
    const { wrapper } = await open('?from=en')
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).toContain('could not tell which languages')
  })
})
