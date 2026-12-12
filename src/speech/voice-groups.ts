import type { VoiceInfo } from '@/speech/engine'

/** One voice of a group: its standard form (no variant) or a named variant. */
export interface VoiceChoice {
  voice: VoiceInfo
  /** Variant name ("Max"), or null for the voice in its standard form. */
  variant: string | null
}

/** A voice and its variants, shown as one entry of the voice list. */
export interface VoiceGroup {
  /** Name of the voice without its variant, as the system gives it. */
  name: string
  /** The standard form first, then the variants by name. */
  choices: VoiceChoice[]
}

/** A voice picked in a list of groups. */
export interface VoicePick {
  group: VoiceGroup
  choice: VoiceChoice
}

/**
 * espeak-ng variants through Speech Dispatcher: "Spanish (Spain)+Max" in Firefox,
 * "Spanish (Spain)+Max espeak-ng" in Chromium (the module name follows the variant).
 */
const VARIANT = /^(.+?)\+(\S+)(.*)$/

/**
 * Splits a system voice name into its voice and its variant (ADR 0031: espeak-ng gives about 105
 * variants of each voice).
 * @param name - voice name as the system gives it
 * @returns the name without the variant, and the variant or null
 */
export function splitVoiceName(name: string): {
  base: string
  variant: string | null
} {
  const match = VARIANT.exec(name)
  if (!match) return { base: name, variant: null }
  const [, before = '', variant = '', after = ''] = match
  return { base: before + after, variant }
}

/** Punctuation ignored: "English (America)" comes before "English (America, New York City)". */
const byName = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { ignorePunctuation: true })

/**
 * Order of the voices of a language: the system default first, then by voice, each voice in its
 * standard form before its variants, variants by name. The engine's first voice, used when none
 * was chosen, is then the one the voice picker shows.
 * @param a - a voice
 * @param b - another voice
 * @returns a negative number when `a` comes first
 */
export function compareVoices(a: VoiceInfo, b: VoiceInfo): number {
  const first = splitVoiceName(a.name)
  const second = splitVoiceName(b.name)
  if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
  if (first.base !== second.base) return byName(first.base, second.base)
  if (first.variant === null || second.variant === null)
    return Number(first.variant !== null) - Number(second.variant !== null)
  return byName(first.variant, second.variant)
}

/**
 * Groups voices by voice, so hundreds of variants do not flood the list. The group of the default
 * voice comes first, then by name; in a group the standard form comes first.
 * @param voices - voices of one language
 * @returns the groups, each with at least one choice
 */
export function groupVoices(voices: readonly VoiceInfo[]): VoiceGroup[] {
  const groups = new Map<string, VoiceGroup>()
  for (const voice of [...voices].sort(compareVoices)) {
    const { base, variant } = splitVoiceName(voice.name)
    const group = groups.get(base) ?? { name: base, choices: [] }
    group.choices.push({ voice, variant })
    groups.set(base, group)
  }
  return [...groups.values()]
}

/**
 * Finds a voice in the groups.
 * @param groups - groups from {@link groupVoices}
 * @param id - stored voice id, or null
 * @returns the voice, the first one when it is missing, or null without voices
 */
export function pickVoice(
  groups: readonly VoiceGroup[],
  id: string | null
): VoicePick | null {
  for (const group of groups) {
    const choice = group.choices.find((item) => item.voice.id === id)
    if (choice) return { group, choice }
  }
  const group = groups[0]
  const choice = group?.choices[0]
  return group && choice ? { group, choice } : null
}
