import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { type SpeechEngine, SpeechError, type VoiceInfo } from '@/speech/engine'
import { SystemSpeechEngine } from '@/speech/system-engine'
import DwVoicePicker from '@/ui/components/DwVoicePicker.vue'
import * as picker from '@/ui/voice-picker'
import {
  loadVoiceGroups,
  MAX_SAMPLE,
  pageSpeechEngine,
  SAMPLE_KEY,
  testVoice,
  VOICES_HELP_URL,
  voiceSample
} from '@/ui/voice-picker'

import { mockI18n } from './support/i18n'

const voice = (name: string, lang = 'es'): VoiceInfo => ({
  id: `id:${name}`,
  name,
  lang,
  isDefault: false
})

const SPANISH = [
  voice('Spanish (Latin America) espeak-ng', 'es-419'),
  voice('Spanish (Latin America)+Max espeak-ng', 'es-419'),
  voice('Spanish (Spain) espeak-ng')
]

const fakeEngine = (
  voices: VoiceInfo[] = SPANISH,
  speak: SpeechEngine['speak'] = vi.fn(async () => 1500)
): SpeechEngine => ({
  id: 'fake',
  voices: vi.fn(async (language: string) =>
    voices.filter((item) => item.lang.startsWith(language))
  ),
  speak,
  cancel: vi.fn()
})

describe('voiceSample', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    mockI18n('en')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reads the sentence from the catalog of the voice language', async () => {
    const load = vi.fn(async () => ({
      [SAMPLE_KEY]: { message: 'Hola. Así suena Dubwave con esta voz.' }
    }))
    expect(await voiceSample('es', load)).toBe(
      'Hola. Así suena Dubwave con esta voz.'
    )
    expect(load).toHaveBeenCalledWith('es')
  })

  it('falls back to the interface sentence for a bad or missing catalog', async () => {
    const english = 'Hello. This is how Dubwave sounds with this voice.'
    for (const catalog of [
      null,
      [],
      {},
      { [SAMPLE_KEY]: 'text' },
      { [SAMPLE_KEY]: { message: ' ' } },
      { [SAMPLE_KEY]: { message: 'x'.repeat(MAX_SAMPLE + 1) } }
    ])
      expect(await voiceSample('es', async () => catalog)).toBe(english)
    expect(
      await voiceSample('es', () => Promise.reject(new Error('gone')))
    ).toBe(english)
  })

  it('fetches the packaged catalog by default', async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ [SAMPLE_KEY]: { message: 'Hola.' } })
    )
    vi.stubGlobal('fetch', fetchMock)
    expect(await voiceSample('es')).toBe('Hola.')
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(
      /\/_locales\/es\/messages\.json$/
    )
  })
})

describe('voice picker helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses the system engine of the page when the browser has one', () => {
    vi.stubGlobal('speechSynthesis', undefined)
    expect(pageSpeechEngine()).toBeNull()
    vi.stubGlobal('speechSynthesis', { getVoices: () => [] })
    vi.stubGlobal('SpeechSynthesisUtterance', vi.fn())
    expect(pageSpeechEngine()).toBeInstanceOf(SystemSpeechEngine)
  })

  it('groups the voices of a language, none without an engine', async () => {
    expect(await loadVoiceGroups(null, 'es')).toEqual([])
    const groups = await loadVoiceGroups(fakeEngine(), 'es')
    expect(groups.map((group) => group.choices.length)).toEqual([2, 1])
    const broken = fakeEngine()
    broken.voices = () => Promise.reject(new Error('x'))
    expect(await loadVoiceGroups(broken, 'es')).toEqual([])
  })

  it('speaks the sample at normal speed and reports failures', async () => {
    const engine = fakeEngine()
    expect(await testVoice(engine, 'id:a', 'es', 'Hola.')).toBeNull()
    expect(engine.speak).toHaveBeenCalledWith('Hola.', {
      voice: 'id:a',
      lang: 'es',
      rate: 1
    })
    expect(await testVoice(null, null, 'es', 'Hola.')).toBe('no-voice')
    const refused = fakeEngine(SPANISH, () =>
      Promise.reject(new SpeechError('not-allowed'))
    )
    expect(await testVoice(refused, null, 'es', 'Hola.')).toBe('not-allowed')
    const broken = fakeEngine(SPANISH, () => Promise.reject(new Error('x')))
    expect(await testVoice(broken, null, 'es', 'Hola.')).toBe('failed')
  })
})

describe('DwVoicePicker', () => {
  let engine: SpeechEngine

  beforeEach(() => {
    fakeBrowser.reset()
    mockI18n('en')
    engine = fakeEngine()
    vi.spyOn(picker, 'pageSpeechEngine').mockImplementation(() => engine)
    vi.spyOn(picker, 'voiceSample').mockResolvedValue('Hola.')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const open = async (props: Record<string, unknown> = {}) => {
    const wrapper = mount(DwVoicePicker, {
      props: {
        language: 'es',
        voiceId: null,
        label: 'Spanish voice',
        ...props
      }
    })
    await flushPromises()
    return wrapper
  }

  it('says it is looking for voices until they load', () => {
    const wrapper = mount(DwVoicePicker, {
      props: { language: 'es', voiceId: null, label: 'Spanish voice' }
    })
    expect(wrapper.get('[role="status"]').text()).toBe('Looking for voices…')
  })

  it('lists the voices and the variants of the chosen one', async () => {
    const wrapper = await open({
      voiceId: 'id:Spanish (Latin America)+Max espeak-ng'
    })
    const [voices, variants] = wrapper.findAll('select')
    expect(voices?.findAll('option').map((o) => o.text())).toEqual([
      'Spanish (Latin America) espeak-ng',
      'Spanish (Spain) espeak-ng'
    ])
    expect(variants?.findAll('option').map((o) => o.text())).toEqual([
      'Standard',
      'Max'
    ])
    expect((variants?.element as HTMLSelectElement).value).toBe(
      'id:Spanish (Latin America)+Max espeak-ng'
    )
    expect(wrapper.text()).toContain('Variant')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('emits the chosen voice and variant', async () => {
    const wrapper = await open()
    await wrapper
      .findAll('select')[1]
      ?.setValue('id:Spanish (Latin America)+Max espeak-ng')
    await wrapper.findAll('select')[0]?.setValue('1')
    expect(wrapper.emitted('choose')).toEqual([
      ['id:Spanish (Latin America)+Max espeak-ng'],
      ['id:Spanish (Spain) espeak-ng']
    ])
  })

  it('hides the variant list for a voice without variants', async () => {
    const wrapper = await open({ voiceId: 'id:Spanish (Spain) espeak-ng' })
    expect(wrapper.findAll('select')).toHaveLength(1)
    const select = wrapper.get('select')
    ;(select.element as HTMLSelectElement).selectedIndex = -1
    await select.trigger('change')
    expect(wrapper.emitted('choose')).toBeUndefined()
  })

  it('explains how to get voices when the language has none', async () => {
    engine = fakeEngine([])
    const wrapper = await open()
    expect(wrapper.text()).toContain(
      'No Spanish voice on this device. The dub needs a voice installed on your system.'
    )
    expect(wrapper.get('a').attributes('href')).toBe(VOICES_HELP_URL)
    expect(wrapper.find('select').exists()).toBe(false)
  })

  it('tests the voice with the sample and reports a failure', async () => {
    const speak = vi.fn(async () => 1500)
    engine = fakeEngine(SPANISH, speak)
    const wrapper = await open({ testable: true })
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(speak).toHaveBeenCalledWith('Hola.', {
      voice: 'id:Spanish (Latin America) espeak-ng',
      lang: 'es',
      rate: 1
    })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    speak.mockRejectedValueOnce(new SpeechError('interrupted'))
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    speak.mockRejectedValueOnce(new SpeechError('failed'))
    await wrapper.get('button').trigger('click')
    await flushPromises()
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toBe('The voice could not be played.')
    expect(wrapper.get('button').attributes('aria-describedby')).toBe(
      alert.attributes('id')
    )
  })

  it('reloads the voices when the language changes', async () => {
    engine = fakeEngine([...SPANISH, voice('English (America)', 'en')])
    const wrapper = await open()
    await wrapper.setProps({ language: 'en' })
    await flushPromises()
    expect(wrapper.get('select').text()).toBe('English (America)')
  })

  it('keeps the newest language when an older load finishes late', async () => {
    const { promise: slow, resolve: release } =
      Promise.withResolvers<undefined>()
    const english = [voice('English (America)', 'en')]
    engine = fakeEngine([...SPANISH, ...english])
    const voices = engine.voices
    engine.voices = async (language) => {
      if (language === 'es') await slow
      return voices(language)
    }
    const wrapper = mount(DwVoicePicker, {
      props: { language: 'es', voiceId: null, label: 'Voice' }
    })
    await wrapper.setProps({ language: 'en' })
    await flushPromises()
    release(undefined)
    await flushPromises()
    expect(wrapper.get('select').text()).toBe('English (America)')
  })
})
