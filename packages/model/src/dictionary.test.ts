import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  addDictionaryWord,
  normalizeWord,
  readDictionary,
  removeDictionaryWord,
} from './dictionary'

const BUILT_IN = ['Pokémon', 'Pikachu', 'Farfetch’d']
const words = (doc: Y.Doc) => readDictionary(doc, BUILT_IN).map((w) => w.word)

describe('personal dictionary', () => {
  it('normalizes case, accents and curly apostrophes', () => {
    expect(normalizeWord('Pokémon')).toBe('pokemon')
    expect(normalizeWord('Farfetch’d')).toBe("farfetch'd")
  })

  it('starts with the built-in words without storing them', () => {
    const doc = new Y.Doc()
    expect(words(doc)).toEqual(['Farfetch’d', 'Pikachu', 'Pokémon'])
    expect(doc.getMap('dictionary').size).toBe(0)
  })

  it('adds words once, ignoring case', () => {
    const doc = new Y.Doc()
    expect(addDictionaryWord(doc, ' Shallan ', BUILT_IN)).toBe(true)
    expect(addDictionaryWord(doc, 'shallan', BUILT_IN)).toBe(false)
    expect(addDictionaryWord(doc, 'pikachu', BUILT_IN)).toBe(false)
    expect(addDictionaryWord(doc, '  ', BUILT_IN)).toBe(false)
    expect(readDictionary(doc, BUILT_IN)).toContainEqual({ word: 'Shallan', builtIn: false })
  })

  it('removes added and built-in words, and can bring a built-in back', () => {
    const doc = new Y.Doc()
    addDictionaryWord(doc, 'Shallan', BUILT_IN)
    removeDictionaryWord(doc, 'Shallan', BUILT_IN)
    removeDictionaryWord(doc, 'Pikachu', BUILT_IN)
    expect(words(doc)).toEqual(['Farfetch’d', 'Pokémon'])
    expect(addDictionaryWord(doc, 'Pikachu', BUILT_IN)).toBe(true)
    expect(words(doc)).toContain('Pikachu')
  })

  it('syncs between devices', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    addDictionaryWord(a, 'Kaladin', BUILT_IN)
    removeDictionaryWord(b, 'Pikachu', BUILT_IN)
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    expect(words(a)).toEqual(words(b))
    expect(words(a)).toEqual(['Farfetch’d', 'Kaladin', 'Pokémon'])
  })
})
