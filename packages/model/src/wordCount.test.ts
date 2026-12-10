import { describe, expect, it } from 'vitest'
import { countWords } from './wordCount'

describe('countWords', () => {
  it('counts plain prose', () => {
    expect(countWords('The house had been empty for eleven years.')).toBe(8)
  })

  it('treats contractions and hyphenated words as one word', () => {
    expect(countWords("She didn't take the well-worn path.")).toBe(6)
    expect(countWords('It wasn’t hers.')).toBe(3)
  })

  it('ignores Markdown emphasis markers', () => {
    expect(countWords('*Never* go **back**.')).toBe(3)
  })

  it('skips front matter and scene breaks', () => {
    const chapter = [
      '---',
      'title: The Letter',
      'status: draft',
      '---',
      'One two.',
      '',
      '***',
      '',
      'Three.',
    ].join('\n')
    expect(countWords(chapter)).toBe(3)
  })

  it('counts non-Latin scripts', () => {
    expect(countWords('Привет мир')).toBe(2)
  })

  it('ignores writer notes in comments', () => {
    expect(countWords('She ran. <!-- check the pacing here --> Then stopped.')).toBe(4)
    expect(countWords('<!-- a whole\nnote -->\nOne.')).toBe(1)
    expect(countWords('Two words <!-- unfinished note')).toBe(2)
  })

  it('returns 0 for empty text', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   \n ')).toBe(0)
  })
})
