/**
 * Text the voice should say for a subtitle line: what is meant to be heard as words. Subtitles
 * also carry things for the eyes that a voice reads badly or aloud by name: emojis, music notes,
 * sound descriptions for deaf viewers (`[Music]`, `(applause)`), speaker change marks (`>>`) and
 * dialog dashes. Some periods are also read by name ("dot"). The subtitles on screen keep all of it; only the dub leaves it out.
 */

/** Sound descriptions and stage directions: `[Music]`, `(laughs)`, full-width parentheses too. */
const DESCRIPTIONS = /\[[^\]]*\]|\([^)]*\)|（[^）]*）/g
/** Emojis, music notes and other symbols, with the joiners and selectors emojis are built from. */
const SYMBOLS =
  /\p{Extended_Pictographic}|[\p{So}\p{Sk}\p{Co}*_#~^|\\<>]|\u200d|\ufe0e|\ufe0f|\u20e3/gu
/** Speaker change (`>>`) and dialog dashes at the start of a line. */
const LINE_MARKS = /^\s*(?:>>|[-‐–—])\s*/gm
/**
 * Quotation marks, silent anyway: through Speech Dispatcher, espeak-ng says "dot" for the period in
 * `"Yes".`. Apostrophes stay, they are part of words.
 */
const QUOTES = /["“”„‟«»]/g
/** A period stuck to the next sentence ("Hello.Bye"), but not one inside "TED.com" or "U.S.". */
const STUCK_PERIOD = /(\p{Ll})\.(?=[\p{Lu}¿¡])/gu
/** Punctuation left alone at the start, or after a space, by what was removed before it. */
const LOOSE_START = /^[\s.,;:]+/
const LOOSE_SPACE = /\s+(?=[.,;:](?:\s|$))/g
/** Something a voice can say: a letter or a digit in any script. */
const WORD = /[\p{L}\p{N}]/u

/**
 * Removes what a voice should not read from a subtitle line.
 * @param text - subtitle line, already translated; untrusted
 * @returns the words to speak, or an empty string when nothing is left to say
 */
export function speakableText(text: string): string {
  const cleaned = text
    .replace(DESCRIPTIONS, ' ')
    .replace(LINE_MARKS, '')
    .replace(SYMBOLS, ' ')
    .replace(QUOTES, '')
    .replace(STUCK_PERIOD, '$1. ')
    .replace(LOOSE_START, '')
    .replace(LOOSE_SPACE, '')
    .replace(/\s+/g, ' ')
    .trim()
  return WORD.test(cleaned) ? cleaned : ''
}
