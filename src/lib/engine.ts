export function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1))
}

/** 等概率不放回抽取 */
export function sampleUniform<T>(items: T[], count: number): T[] {
  const pool = [...items]
  const picked: T[] = []
  while (picked.length < count && pool.length > 0) {
    picked.push(pool.splice(randInt(0, pool.length - 1), 1)[0])
  }
  return picked
}

/**
 * 模拟崩铁遗器强化分配：
 * - 20% 概率总强化 5 次，80% 概率总强化 4 次
 * - 每次在未达上限的词条中等概率选 1 条 +1，单条上限 6
 */
export function rollEnhanceCounts(rowCount: number, base = 1, maxCount = 6): number[] {
  const total = Math.random() < 0.2 ? 5 : 4
  const counts = new Array<number>(rowCount).fill(base)
  for (let i = 0; i < total; i += 1) {
    const available = counts.flatMap((count, index) => (count < maxCount ? [index] : []))
    if (available.length === 0) break
    counts[available[randInt(0, available.length - 1)]] += 1
  }
  return counts
}
