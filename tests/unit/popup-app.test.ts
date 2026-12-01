import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import PopupApp from '@/ui/popup/PopupApp.vue'

import { mockI18n } from './support/i18n'

describe('PopupApp', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mockI18n('en')
  })

  it('shows the extension name and status', () => {
    const wrapper = mount(PopupApp)
    expect(wrapper.get('h1').text()).toBe('Dubwave')
    expect(wrapper.text()).toContain('is being set up')
  })

  it('opens the settings page', async () => {
    const open = vi
      .spyOn(fakeBrowser.runtime, 'openOptionsPage')
      .mockResolvedValue(undefined)
    await mount(PopupApp).get('button').trigger('click')
    expect(open).toHaveBeenCalledOnce()
  })
})
