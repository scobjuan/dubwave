import { describe, expect, it } from 'vitest'

import type { VoiceInfo } from '@/speech/engine'
import {
  compareVoices,
  groupVoices,
  pickVoice,
  splitVoiceName
} from '@/speech/voice-groups'

const voice = (name: string, isDefault = false): VoiceInfo => ({
  id: `id:${name}`,
  name,
  lang: 'es',
  isDefault
})

describe('splitVoiceName', () => {
  it('reads the espeak-ng variant of Firefox and Chromium names', () => {
    expect(splitVoiceName('Spanish (Spain)+Max')).toEqual({
      base: 'Spanish (Spain)',
      variant: 'Max'
    })
    expect(splitVoiceName('Spanish (Spain)+Max espeak-ng')).toEqual({
      base: 'Spanish (Spain) espeak-ng',
      variant: 'Max'
    })
  })

  it('keeps names without a variant whole', () => {
    expect(splitVoiceName('Spanish (Spain) espeak-ng')).toEqual({
      base: 'Spanish (Spain) espeak-ng',
      variant: null
    })
    expect(splitVoiceName('Microsoft Sabina - Spanish (Mexico)')).toEqual({
      base: 'Microsoft Sabina - Spanish (Mexico)',
      variant: null
    })
    expect(splitVoiceName('+Max')).toEqual({ base: '+Max', variant: null })
  })
})

describe('groupVoices', () => {
  it('groups variants under their voice, the standard form first', () => {
    const groups = groupVoices([
      voice('Spanish (Latin America)+travis espeak-ng'),
      voice('Spanish (Latin America)+Adam espeak-ng'),
      voice('Spanish (Latin America) espeak-ng'),
      voice('Spanish (Spain)+Max espeak-ng'),
      voice('Spanish (Spain) espeak-ng')
    ])
    expect(groups.map((group) => group.name)).toEqual([
      'Spanish (Latin America) espeak-ng',
      'Spanish (Spain) espeak-ng'
    ])
    expect(groups[0]?.choices.map((choice) => choice.variant)).toEqual([
      null,
      'Adam',
      'travis'
    ])
    expect(groups[1]?.choices.map((choice) => choice.variant)).toEqual([
      null,
      'Max'
    ])
  })

  it('puts the default group first, then the groups by name', () => {
    const groups = groupVoices([
      voice('Paulina', true),
      voice('Jorge'),
      voice('Mónica')
    ])
    expect(groups.map((group) => group.name)).toEqual([
      'Paulina',
      'Jorge',
      'Mónica'
    ])
    expect(groups.every((group) => group.choices.length === 1)).toBe(true)
  })

  it('sorts variants when a voice has no standard form', () => {
    const groups = groupVoices([voice('Base+Zed'), voice('Base+Amy')])
    expect(groups[0]?.choices.map((choice) => choice.variant)).toEqual([
      'Amy',
      'Zed'
    ])
  })
})

describe('compareVoices', () => {
  const names = (voices: VoiceInfo[]) =>
    [...voices].sort(compareVoices).map((item) => item.name)

  it('orders by voice ignoring punctuation, the standard form first', () => {
    expect(
      names([
        voice('English (America, New York City)+Adam espeak-ng'),
        voice('English (America, New York City) espeak-ng'),
        voice('English (America)+Zed espeak-ng'),
        voice('English (America)+Adam espeak-ng'),
        voice('English (America) espeak-ng')
      ])
    ).toEqual([
      'English (America) espeak-ng',
      'English (America)+Adam espeak-ng',
      'English (America)+Zed espeak-ng',
      'English (America, New York City) espeak-ng',
      'English (America, New York City)+Adam espeak-ng'
    ])
  })

  it('puts the system default before every other voice', () => {
    expect(
      names([voice('Alba'), voice('Zoe', true), voice('Base+Max')])
    ).toEqual(['Zoe', 'Alba', 'Base+Max'])
  })
})

describe('pickVoice', () => {
  const groups = groupVoices([
    voice('Spanish (Spain)'),
    voice('Spanish (Spain)+Max'),
    voice('Spanish (Latin America)')
  ])

  it('finds the stored voice', () => {
    const picked = pickVoice(groups, 'id:Spanish (Spain)+Max')
    expect(picked?.group.name).toBe('Spanish (Spain)')
    expect(picked?.choice.variant).toBe('Max')
  })

  it('falls back to the first voice when the stored one is missing', () => {
    for (const id of [null, 'id:gone']) {
      const picked = pickVoice(groups, id)
      expect(picked?.choice.voice.name).toBe('Spanish (Latin America)')
    }
  })

  it('picks nothing without voices', () => {
    expect(pickVoice([], 'id:x')).toBeNull()
  })
})
