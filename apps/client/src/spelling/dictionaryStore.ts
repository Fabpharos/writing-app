import {
  addDictionaryWord,
  readDictionary,
  removeDictionaryWord,
  type DictionaryWord,
} from '@spanreed/model'
import type * as Y from 'yjs'
import { create } from 'zustand'
import { POKEMON_NAMES } from './pokemonNames'
import { dictionaryKeys } from './words'

/** Words every dictionary starts with. The writer can remove any of them. */
export const BUILT_IN_WORDS: readonly string[] = ['Pokémon', 'Pokemon', ...POKEMON_NAMES]

interface DictionaryState {
  library: Y.Doc | null
  words: DictionaryWord[]
  /** Normalized lookup keys, for the editor. */
  keys: Set<string>
}

const builtIn = BUILT_IN_WORDS.map((word) => ({ word, builtIn: true }))

/** The personal dictionary, mirrored from the library doc by `watchDictionary`. */
export const useDictionary = create<DictionaryState>(() => ({
  library: null,
  words: builtIn,
  keys: dictionaryKeys(BUILT_IN_WORDS),
}))

/** Keeps `useDictionary` in step with the library doc. Returns a stop function. */
export function watchDictionary(library: Y.Doc): () => void {
  const refresh = () => {
    const words = readDictionary(library, BUILT_IN_WORDS)
    useDictionary.setState({
      library,
      words,
      keys: dictionaryKeys(words.map((w) => w.word)),
    })
  }
  const map = library.getMap('dictionary')
  map.observe(refresh)
  refresh()
  return () => {
    map.unobserve(refresh)
    if (useDictionary.getState().library === library) useDictionary.setState({ library: null })
  }
}

/** Returns false when there's nothing to add or it's already in the dictionary. */
export function addWord(word: string): boolean {
  const { library } = useDictionary.getState()
  return library ? addDictionaryWord(library, word, BUILT_IN_WORDS) : false
}

export function removeWord(word: string): void {
  const { library } = useDictionary.getState()
  if (library) removeDictionaryWord(library, word, BUILT_IN_WORDS)
}
