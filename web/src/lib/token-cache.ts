export function calculateCacheRate(
  inputTokens: number,
  outputTokens: number,
  cacheWriteTokens: number,
  cacheReadTokens: number
): number {
  const baseTokens = inputTokens + outputTokens
  const cachedTokens = cacheWriteTokens + cacheReadTokens
  const total =
    cachedTokens > baseTokens ? baseTokens + cachedTokens : baseTokens

  return total > 0 ? (cachedTokens / total) * 100 : 0
}
