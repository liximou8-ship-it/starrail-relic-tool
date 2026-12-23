#!/usr/bin/env node
/**
 * 数据与交互前置检查（不依赖浏览器）：
 *   npm run smoke
 *
 * 复用 src/lib 的真实解析 / 校验逻辑，输出：
 *   - 每个套装的有效部位列表（availableSlots）
 *   - 正向流程测试可用的套装（自动跳过 availableSlots.length === 0）
 *   - 空值拦截测试用例（部位全为 - 的套装）
 */

import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'

const root = process.cwd()

const bundled = await build({
  stdin: {
    contents: [
      "export { parseRelics, parseAffixes, availableSlots } from './src/lib/data'",
      "export { validateData } from './src/lib/validate'",
    ].join('\n'),
    resolveDir: root,
    sourcefile: 'smoke-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
})

const lib = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
)

const relics = lib.parseRelics(fs.readFileSync(path.join(root, 'data', 'relics.md'), 'utf8'))
const affixes = lib.parseAffixes(fs.readFileSync(path.join(root, 'data', 'affixes.md'), 'utf8'))
const report = lib.validateData(relics.sets, affixes, [...relics.issues, ...affixes.issues])

const rows = relics.sets.map((set) => ({
  name: set.name,
  slots: lib.availableSlots(set),
}))
const usable = rows.filter((row) => row.slots.length > 0)
const blocked = rows.filter((row) => row.slots.length === 0)

console.log('==== 数据概览 ====')
console.log(
  `套装 ${report.setCount} 套 | 主词条 ${report.mainCount}/${report.mainExpected} | ` +
    `副词条 ${report.subCount}/${report.subExpected} | ` +
    `错误 ${report.errorCount} 项 / 警告 ${report.warnCount} 项`,
)

console.log('\n==== 正向流程候选（自动跳过无有效部位的套装）====')
console.log(`可测套装 ${usable.length} 套${usable.length ? `，示例：${usable[0].name}（${usable[0].slots.join('、')}）` : ''}`)
if (blocked.length > 0) {
  console.log(`跳过 ${blocked.length} 套：${blocked.map((row) => `${row.name}（0 个有效部位）`).join('、')}`)
} else {
  console.log('跳过 0 套：当前数据中每个套装都至少有一个有效部位')
}

console.log('\n==== 空值拦截用例 ====')
if (blocked.length > 0) {
  const target = blocked[0]
  console.log(
    `${target.name}：期望「2. 部位」disabled 且占位为「暂无可选部位」，` +
      '主词条 / 4 行副词条与词条数 / 两个随机按钮 / 生成指令 / 复制指令 全部 disabled',
  )
} else {
  console.log('未找到部位全空的套装；该拦截逻辑仍需在浏览器中手动确认')
}

const positivePass = usable.length > 0
const negativePass = blocked.length > 0

console.log('\n==== 结论 ====')
console.log(`正向流程候选：${positivePass ? 'PASS' : 'FAIL'}`)
console.log(`空值拦截用例：${negativePass ? 'PASS' : '（当前数据无全空套装，跳过）'}`)

process.exit(positivePass ? 0 : 1)
