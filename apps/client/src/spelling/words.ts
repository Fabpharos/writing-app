import { normalizeWord } from '@spanreed/model'

/**
 * A word as spellcheckers see it: letters and digits, with apostrophes and hyphens
 * allowed inside ("Farfetch’d", "Ho-Oh", "Pikachu's").
 */
export const WORD_RE =
  /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*(?:-[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*)*/gu

/**
 * Lookup keys for a dictionary. Multi-word entries ("Tapu Koko", "Mr. Mime") add
 * each of their words, since that's how they're checked in running text.
 */
export function dictionaryKeys(words: Iterable<string>): Set<string> {
  const keys = new Set<string>()
  for (const word of words) {
    const whole = normalizeWord(word)
    if (whole) keys.add(whole)
    for (const part of word.match(WORD_RE) ?? []) keys.add(normalizeWord(part))
  }
  return keys
}

const POSSESSIVE = /'s$/

export function isKnownWord(token: string, keys: ReadonlySet<string>): boolean {
  const key = normalizeWord(token)
  return keys.has(key) || (POSSESSIVE.test(key) && keys.has(key.replace(POSSESSIVE, '')))
}

/**
 * The ranges in `text` spellcheck should skip. A hyphenated word that isn't known
 * as a whole has its known parts skipped, so "Pikachu-lik" still flags "lik".
 */
export function knownWordRanges(text: string, keys: ReadonlySet<string>): [number, number][] {
  const out: [number, number][] = []
  if (!keys.size) return out
  for (const m of text.matchAll(WORD_RE)) {
    const start = m.index
    const token = m[0]
    if (isKnownWord(token, keys)) {
      out.push([start, start + token.length])
      continue
    }
    if (!token.includes('-')) continue
    let offset = 0
    for (const part of token.split('-')) {
      if (isKnownWord(part, keys)) out.push([start + offset, start + offset + part.length])
      offset += part.length + 1
    }
  }
  return out
}

/** The word at `column` (in it or touching it), if any. */
export function wordAt(lineText: string, column: number): string | null {
  for (const m of lineText.matchAll(WORD_RE)) {
    if (m.index <= column && column <= m.index + m[0].length) return m[0]
  }
  return null
}
