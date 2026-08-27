import { describe, it, expect } from 'vitest'
import { chipLabel } from '../src/lib/chipLabel'

describe('chipLabel', () => {
  it('leaves a real title alone', () => {
    expect(chipLabel('Genesis 1')).toBe('Genesis 1')
  })
  it('caps a paragraph promoted to a title', () => {
    const para = 'Videos roll in—two friends walking side by side, and in an instant, one is gone.'
    const out = chipLabel(para)
    expect(out.length).toBeLessThanOrEqual(40)
    expect(out.endsWith('…')).toBe(true)
  })
  it('collapses whitespace and survives empty input', () => {
    expect(chipLabel('  a   b  ')).toBe('a b')
    expect(chipLabel('')).toBe('')
  })
})
