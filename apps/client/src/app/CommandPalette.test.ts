import { describe, expect, it } from 'vitest'
import { fuzzyScore } from './CommandPalette'

describe('fuzzyScore', () => {
  it('matches everything with an empty query', () => {
    expect(fuzzyScore('', 'New chapter')).toBeGreaterThan(0)
  })

  it('ranks substring matches above scattered ones', () => {
    expect(fuzzyScore('chap', 'New chapter')).toBeGreaterThan(fuzzyScore('nch', 'New chapter'))
  })

  it('matches initials in order', () => {
    expect(fuzzyScore('nc', 'New chapter')).toBeGreaterThan(0)
  })

  it('rejects letters out of order or missing', () => {
    expect(fuzzyScore('xyz', 'New chapter')).toBe(0)
    expect(fuzzyScore('rn', 'New chapter')).toBe(0)
  })

  it('ignores case', () => {
    expect(fuzzyScore('WEIR', 'The Weir')).toBeGreaterThan(0)
  })
})
