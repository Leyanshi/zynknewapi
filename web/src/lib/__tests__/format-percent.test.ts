import { expect, test } from 'vitest'

import { toIntlLocale } from '@/i18n/languages'

import { formatPercent } from '../format'

test.each([
  ['en', '12.35%'],
  ['zhCN', '12.35%'],
  ['zhTW', '12.35%'],
  ['fr', '12,35\u00a0%'],
  ['ja', '12.35%'],
  ['ru', '12,35\u00a0%'],
  ['vi', '12,35%'],
  ['not a language', formatPercent(12.345)],
])('formats 12.345 percent for %s as %s', (language, expected) => {
  expect(formatPercent(12.345, toIntlLocale(language))).toBe(expected)
})
