import { describe, expect, it } from 'vitest'

import { speakableText } from '@/speech/speakable'

describe('speakableText', () => {
  it('keeps ordinary lines as they are', () => {
    expect(speakableText('Hola, ¿cómo estás? Son $5, el 50%.')).toBe(
      'Hola, ¿cómo estás? Son $5, el 50%.'
    )
    expect(speakableText('Línea uno\nlínea dos')).toBe('Línea uno línea dos')
  })

  it('leaves out music notes but keeps the lyrics between them', () => {
    expect(speakableText('♪ Just keep swimming ♪')).toBe('Just keep swimming')
    expect(speakableText('♫ ♬ ♩')).toBe('')
  })

  it('leaves out emojis, keycaps and pictographs', () => {
    // Written as escapes: the repository allows no emojis (RULES.md 1.1).
    expect(
      speakableText('Te quiero \u2764\ufe0f \u{1F602}\u{1F44D}\u{1F3FD} mucho')
    ).toBe('Te quiero mucho')
    expect(speakableText('Paso 1\ufe0f\u20e3')).toBe('Paso 1')
    expect(speakableText('\u{1F468}\u200d\u{1F469}\u200d\u{1F467}')).toBe('')
  })

  it('leaves out sound descriptions and stage directions', () => {
    expect(speakableText('[Música]')).toBe('')
    expect(speakableText('[Aplausos] Gracias. (risas)')).toBe('Gracias.')
    expect(speakableText('（笑）ありがとう')).toBe('ありがとう')
  })

  it('leaves out speaker marks and dialog dashes', () => {
    expect(speakableText('>> Bienvenidos.')).toBe('Bienvenidos.')
    expect(speakableText('- ¿Vienes?\n- Sí.')).toBe('¿Vienes? Sí.')
    expect(speakableText('*suspira* bueno')).toBe('suspira bueno')
  })

  it('leaves out quotation marks: espeak-ng says "dot" for a period after one', () => {
    expect(speakableText('Y yo digo: "Sí".')).toBe('Y yo digo: Sí.')
    expect(speakableText('«Verdad», “belleza”.')).toBe('Verdad, belleza.')
    expect(speakableText("I don't know. It’s fine.")).toBe(
      "I don't know. It’s fine."
    )
  })

  it('leaves no period that a voice would read by name', () => {
    expect(speakableText('Hola.Adiós.¿Vienes?')).toBe('Hola. Adiós. ¿Vienes?')
    expect(speakableText('.Hola')).toBe('Hola')
    expect(speakableText('Gracias (risas). Adiós')).toBe('Gracias. Adiós')
    // Here the period is a word, or part of a number.
    expect(speakableText('TED.com, 3.5 y EE.UU.')).toBe('TED.com, 3.5 y EE.UU.')
  })

  it('says nothing for lines without words', () => {
    expect(speakableText('')).toBe('')
    expect(speakableText('... !!! ???')).toBe('')
  })
})
