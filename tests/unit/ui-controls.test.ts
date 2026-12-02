import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_SETTINGS, saveSettings } from '@/shared/settings'
import DwSegmented from '@/ui/components/DwSegmented.vue'
import DwSwitch from '@/ui/components/DwSwitch.vue'
import { type UseSettings, useSettings } from '@/ui/composables/use-settings'
import {
  grantedSites,
  hasAllSites,
  hasSite,
  removeAllSites,
  removeSite,
  requestAllSites,
  requestSite
} from '@/ui/site-access'
import { applyTheme } from '@/ui/theme'

describe('DwSwitch', () => {
  it('is a labelled switch that emits the opposite value', async () => {
    const wrapper = mount(DwSwitch, {
      props: { modelValue: false, label: 'On' }
    })
    const button = wrapper.get('button')
    expect(button.attributes('role')).toBe('switch')
    expect(button.attributes('aria-checked')).toBe('false')
    expect(button.attributes('aria-label')).toBe('On')
    await button.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
  })
})

describe('DwSegmented', () => {
  const options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
    { value: 'c', label: 'C' }
  ] as const

  it('selects by click and moves with the arrow keys, wrapping around', async () => {
    const wrapper = mount(DwSegmented, {
      props: { modelValue: 'a', options, labelledby: 'x' },
      attachTo: document.body
    })
    const radios = wrapper.findAll('[role="radio"]')
    expect(radios.map((radio) => radio.attributes('aria-checked'))).toEqual([
      'true',
      'false',
      'false'
    ])
    expect(radios.map((radio) => radio.attributes('tabindex'))).toEqual([
      '0',
      '-1',
      '-1'
    ])
    await radios[1]?.trigger('click')
    await radios[0]?.trigger('keydown', { key: 'ArrowLeft' })
    await radios[2]?.trigger('keydown', { key: 'ArrowDown' })
    await radios[0]?.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')).toEqual([['b'], ['c'], ['a']])
    expect(document.activeElement?.textContent.trim()).toBe('A')
    wrapper.unmount()
  })
})

describe('applyTheme', () => {
  it('sets the theme attribute read by the tokens', () => {
    applyTheme(document, 'light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})

describe('useSettings', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('loads, applies the theme, saves and follows changes from other pages', async () => {
    let api: UseSettings | undefined
    const wrapper = mount(
      defineComponent({
        setup() {
          api = useSettings(document)
          return () => h('p', api?.settings.value?.theme)
        }
      })
    )
    await api?.ready
    expect(api?.settings.value).toEqual(DEFAULT_SETTINGS)
    expect(document.documentElement.dataset.theme).toBe('dark')
    await api?.update((current) => ({ ...current, theme: 'system' }))
    expect(document.documentElement.dataset.theme).toBe('system')
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'light' })
    await flushPromises()
    expect(wrapper.text()).toBe('light')
    wrapper.unmount()
  })
})

describe('site access', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks the browser for the right origins', async () => {
    const contains = vi
      .spyOn(fakeBrowser.permissions, 'contains')
      .mockResolvedValue(true as never)
    const request = vi
      .spyOn(fakeBrowser.permissions, 'request')
      .mockResolvedValue(true as never)
    const remove = vi
      .spyOn(fakeBrowser.permissions, 'remove')
      .mockResolvedValue(true as never)
    expect(await hasAllSites()).toBe(true)
    expect(await hasSite('a.example.com')).toBe(true)
    expect(await requestAllSites()).toBe(true)
    expect(await requestSite('a.example.com')).toBe(true)
    expect(await removeAllSites()).toBe(true)
    expect(await removeSite('a.example.com')).toBe(true)
    expect(contains.mock.calls).toEqual([
      [{ origins: ['<all_urls>'] }],
      [{ origins: ['*://a.example.com/*'] }]
    ])
    expect(request.mock.calls[1]).toEqual([
      { origins: ['*://a.example.com/*'] }
    ])
    expect(remove.mock.calls[0]).toEqual([{ origins: ['<all_urls>'] }])
  })

  it('lists sites granted one by one', async () => {
    vi.spyOn(fakeBrowser.permissions, 'getAll').mockResolvedValue({
      origins: [
        '<all_urls>',
        '*://b.example.com/*',
        'https://c.example.com/*',
        '*://a.example.com/*'
      ]
    } as never)
    expect(await grantedSites()).toEqual(['a.example.com', 'b.example.com'])
    vi.mocked(fakeBrowser.permissions.getAll).mockResolvedValue({} as never)
    expect(await grantedSites()).toEqual([])
  })
})
