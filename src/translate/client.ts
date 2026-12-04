import { browser } from 'wxt/browser'

import type { LanguagePair } from './engine'
import {
  AVAILABILITY,
  type AvailabilityResponse,
  parseAvailabilityResponse
} from './messages'

/**
 * Asks the translation host whether a pair can be translated (content scripts and extension
 * pages, ADR 0027).
 * @param pair - languages
 * @returns the validated answer; a failed message becomes a `failed` error
 */
export async function askAvailability(
  pair: LanguagePair
): Promise<AvailabilityResponse> {
  try {
    const answer: unknown = await browser.runtime.sendMessage({
      type: AVAILABILITY,
      pair
    })
    return parseAvailabilityResponse(answer)
  } catch {
    return { ok: false, error: 'failed' }
  }
}
