import { expect, test } from 'vitest'

import { calculateCacheRate } from '../token-cache'

test.each([
  { input: 700, output: 300, write: 1000, read: 2000, expected: 75 },
  { input: 1200, output: 800, write: 200, read: 300, expected: 25 },
  { input: 80, output: 20, write: 60, read: 40, expected: 100 },
  { input: 0, output: 0, write: 30, read: 20, expected: 100 },
  { input: 80, output: 20, write: 0, read: 0, expected: 0 },
  { input: 0, output: 0, write: 0, read: 0, expected: 0 },
])(
  'reports $expected% for input=$input output=$output write=$write read=$read',
  ({ input, output, write, read, expected }) => {
    expect(calculateCacheRate(input, output, write, read)).toBe(expected)
  }
)
