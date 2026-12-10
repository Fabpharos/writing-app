import { describe, expect, it } from 'vitest'
import { BUILT_IN_WORDS } from './dictionaryStore'
import { POKEMON_NAMES } from './pokemonNames'
import { dictionaryKeys, knownWordRanges, wordAt } from './words'

const keys = dictionaryKeys(BUILT_IN_WORDS)
const known = (text: string) => knownWordRanges(text, keys).map(([a, b]) => text.slice(a, b))

describe('dictionary matching', () => {
  it('has every Pokémon, plus the word itself', () => {
    expect(POKEMON_NAMES).toHaveLength(1025)
    expect(POKEMON_NAMES[0]).toBe('Bulbasaur')
    expect(POKEMON_NAMES[1024]).toBe('Pecharunt')
    expect(known('A Pokemon, a Pokémon, a POKEMON.')).toEqual(['Pokemon', 'Pokémon', 'POKEMON'])
  })

  it('finds names in running text, including possessives', () => {
    expect(known("Pikachu's paw hit Gengar.")).toEqual(["Pikachu's", 'Gengar'])
  })

  it('handles punctuation and accents in names', () => {
    expect(known("Ho-Oh and Farfetch’d and Farfetch'd and Flabebe")).toEqual([
      'Ho-Oh',
      'Farfetch’d',
      "Farfetch'd",
      'Flabebe',
    ])
    expect(known('Mr. Mime met Tapu Koko and Nidoran.')).toContain('Mime')
    expect(known('Tapu Koko')).toEqual(['Tapu', 'Koko'])
    expect(known('Nidoran')).toEqual(['Nidoran'])
  })

  it('leaves ordinary words and typos alone', () => {
    expect(known('The quick brwn fox')).toEqual([])
    expect(known('Pikachu-lik')).toEqual(['Pikachu'])
  })

  it('finds the word at the cursor', () => {
    expect(wordAt('He saw Farfetch’d fly.', 10)).toBe('Farfetch’d')
    expect(wordAt('He saw Farfetch’d fly.', 17)).toBe('Farfetch’d')
    expect(wordAt('  ', 1)).toBeNull()
  })
})
