import { describe, expect, it } from 'vitest'
import { scrollStep } from './useDragAutoScroll'

describe('scrollStep', () => {
  it('does not scroll in the middle of the list', () => {
    expect(scrollStep(400, 0, 800)).toBe(0)
  })
  it('scrolls up near the top, faster the closer to the edge', () => {
    const slow = scrollStep(50, 0, 800)
    const fast = scrollStep(5, 0, 800)
    expect(slow).toBeLessThan(0)
    expect(fast).toBeLessThan(slow)
  })
  it('scrolls down near the bottom, and caps the speed', () => {
    expect(scrollStep(790, 0, 800)).toBeGreaterThan(0)
    expect(scrollStep(5000, 0, 800)).toBe(22)
    expect(scrollStep(-5000, 0, 800)).toBe(-22)
  })
})
