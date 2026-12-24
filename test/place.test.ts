import { expect, test } from 'bun:test'
import { fit } from '../src/place'

const free = { left: 0, top: 0, right: 1920, bottom: 1020 }
const inside = (b: ReturnType<typeof fit>) => b.left >= free.left && b.top >= free.top && b.right <= free.right && b.bottom <= free.bottom

test('the first window is whole and in the middle, also on a small screen', () => {
  const b = fit(free, 1.25); expect(inside(b)).toBe(true); expect(b.left).toBe(free.right - b.right); expect(b.right - b.left).toBe(1800)
  expect(fit({ left: 0, top: 0, right: 3840, bottom: 2100 }, 1)).toEqual({ left: 1200, top: 600, right: 2640, bottom: 1500 })
})
test('a window comes back where it was, and never outside the screen', () => {
  const was = { left: 100, top: 80, right: 1500, bottom: 900 }; expect(fit(free, 1, was)).toEqual(was)
  expect(inside(fit(free, 1, { left: 1500, top: 700, right: 3000, bottom: 1600 }))).toBe(true); expect(inside(fit(free, 1, { left: -900, top: -500, right: 4000, bottom: 3000 }))).toBe(true)
})
