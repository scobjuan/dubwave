import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import * as browserEngine from '@/translate/browser-engine'
import { WINDOW_REPORT } from '@/translate/messages'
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

  it('offers to try again after a failure', async () => {
    const { wrapper, sent } = await open('?from=es&to=en')
    sent.mockRejectedValue(new Error('no background'))
    await wrapper.find('button').trigger('click')
    finish(false)
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('Download failed')
    expect(wrapper.text()).toContain('Check your connection')
    expect(wrapper.find('button').text()).toBe('Try again')
  })

  it('says so when the URL names no pair', async () => {
    const { wrapper } = await open('?from=en')
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).toContain('could not tell which languages')
  })
})
