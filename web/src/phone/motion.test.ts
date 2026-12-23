import { expect, test } from 'vitest'
import { spring, SOFT, SP } from './motion.ts'

test('a spring is a linear() easing from 0 to 1 with its own length', () => {
  const { easing, duration } = spring(240, 20)
  const points = easing.slice('linear('.length, -1).split(', ').map(Number)
  expect(points[0]).toBe(0)
  expect(points.at(-1)).toBe(1)
  expect(points).toHaveLength(41)
  expect(duration).toBeGreaterThan(200)
  expect(duration).toBeLessThanOrEqual(2500)
})

test('the spring for things that move overshoots and the one for progress does not', () => {
  const max = (easing: string) => Math.max(...easing.slice(7, -1).split(', ').map(Number))
  expect(max(SP.easing)).toBeGreaterThan(1)
  expect(max(SOFT.easing)).toBeLessThanOrEqual(1.001)
})
