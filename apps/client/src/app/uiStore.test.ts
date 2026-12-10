import { beforeEach, describe, expect, it } from 'vitest'
import { sessionWords, useSession } from './uiStore'

describe('session word count', () => {
  beforeEach(() => useSession.setState({ baseline: {}, current: {} }))

  it('counts words typed since the chapter was first opened', () => {
    const { record } = useSession.getState()
    record('c1', 100)
    record('c1', 130)
    expect(sessionWords(useSession.getState())).toBe(30)
  })

  it('does not count words that arrived from another device', () => {
    const { record } = useSession.getState()
    record('c1', 0)
    record('c1', 500, true) // synced in
    record('c1', 520) // then typed 20
    expect(sessionWords(useSession.getState())).toBe(20)
  })

  it('never goes negative after deleting', () => {
    const { record } = useSession.getState()
    record('c1', 100)
    record('c1', 40)
    expect(sessionWords(useSession.getState())).toBe(0)
  })
})
