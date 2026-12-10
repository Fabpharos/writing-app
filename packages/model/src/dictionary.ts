import type * as Y from 'yjs'

/*
 * The personal dictionary: words spellcheck should leave alone. Lives in the
 * library doc so it syncs to every device.
 *   dictionary: Y.Map normalizedWord -> the word as typed (added) | false (a built-in
 *   word the writer removed)
 * Built-in words (e.g. Pokémon names) aren't stored, so every device agrees on them
 * without writing a thousand entries into each library.
 */

const dictionaryMap = (doc: Y.Doc) => doc.getMap<string | false>('dictionary')

/** Case-, accent- and apostrophe-insensitive key: "Flabébé" and "flabebe" match. */
export function normalizeWord(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase().trim()
}

export interface DictionaryWord {
  word: string
  builtIn: boolean
}

/** Every word in the dictionary, alphabetical. */
export function readDictionary(doc: Y.Doc, builtIn: readonly string[]): DictionaryWord[] {
  const map = dictionaryMap(doc)
  const out = new Map<string, DictionaryWord>()
  for (const word of builtIn) {
    const key = normalizeWord(word)
    if (map.get(key) !== false && !out.has(key)) out.set(key, { word, builtIn: true })
  }
  map.forEach((value, key) => {
    if (typeof value === 'string' && !out.has(key)) out.set(key, { word: value, builtIn: false })
  })
  return [...out.values()].sort((a, b) =>
    a.word.localeCompare(b.word, undefined, { sensitivity: 'base' }),
  )
}

/** Adds a word. Returns false when it's empty or already there. */
export function addDictionaryWord(doc: Y.Doc, word: string, builtIn: readonly string[]): boolean {
  const clean = word.trim()
  const key = normalizeWord(clean)
  if (!key) return false
  const map = dictionaryMap(doc)
  const isBuiltIn = builtIn.some((w) => normalizeWord(w) === key)
  if (isBuiltIn) {
    if (map.get(key) !== false) return false
    map.delete(key) // un-remove the built-in word
    return true
  }
  if (typeof map.get(key) === 'string') return false
  map.set(key, clean)
  return true
}

export function removeDictionaryWord(doc: Y.Doc, word: string, builtIn: readonly string[]): void {
  const key = normalizeWord(word)
  const map = dictionaryMap(doc)
  if (builtIn.some((w) => normalizeWord(w) === key)) map.set(key, false)
  else map.delete(key)
}
