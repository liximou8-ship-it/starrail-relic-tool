import { parseMarkdownTables, type MarkdownRow, type MarkdownTable } from './markdown'

/** 头 / 手 / 躯干 / 脚 为隧洞遗器，球 / 绳 为位面饰品 */
export const SLOTS = ['头', '手', '躯干', '脚', '球', '绳'] as const
export type Slot = (typeof SLOTS)[number]

export const SLOT_LABEL: Record<Slot, string> = {
  头: '头部',
  手: '手部',
  躯干: '躯干',
  脚: '脚部',
  球: '位面球',
  绳: '连结绳',
}

/** 隧洞遗器（外圈）与位面饰品（内圈）各占 4 / 2 个部位，缺另一侧属正常结构 */
export const OUTER_SLOTS: Slot[] = ['头', '手', '躯干', '脚']
export const INNER_SLOTS: Slot[] = ['球', '绳']

/** 解析 / 校验过程中产生的单条提示 */
export interface DataIssue {
  level: 'error' | 'warn'
  message: string
}

/** LunarCore 主词条按部位独立编号，因此 slot + key + id 共同构成一条记录 */
export interface MainAffix {
  slot: Slot
  key: string
  name: string
  id: number
}

/** 副词条全局通用，只有单一 ID */
export interface SubAffix {
  key: string
  name: string
  id: number
}

export interface RelicSet {
  name: string
  slots: Record<Slot, number | null>
}

/** 当前套装中存在有效数字 ID 的部位（用于下拉框过滤与自动化测试跳过） */
export function availableSlots(set: RelicSet | null | undefined): Slot[] {
  if (!set) return []
  return SLOTS.filter((slot) => set.slots[slot] !== null)
}

export interface AffixData {
  mains: MainAffix[]
  subs: SubAffix[]
}

export interface ParsedAffixes extends AffixData {
  issues: DataIssue[]
}

export interface ParsedRelics {
  sets: RelicSet[]
  issues: DataIssue[]
}

const SLOT_ALIASES: Record<Slot, string[]> = {
  头: ['头', '头部'],
  手: ['手', '手部'],
  躯干: ['躯干', '身'],
  脚: ['脚', '脚部', '足'],
  球: ['球', '位面球'],
  绳: ['绳', '连结绳', '连接绳'],
}

function pickCell(row: MarkdownRow, names: string[]): string {
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== '') return row[name]
  }
  for (const key of Object.keys(row)) {
    if (names.some((name) => key.toLowerCase() === name.toLowerCase())) return row[key]
  }
  return ''
}

/** 按表头名称（含别名）定位部位列，不依赖列索引 */
function slotCell(row: MarkdownRow, slot: Slot): string {
  for (const key of Object.keys(row)) {
    if (SLOT_ALIASES[slot].some((alias) => key.includes(alias))) return row[key]
  }
  return ''
}

function headerHasSlot(table: MarkdownTable, slot: Slot): boolean {
  return table.headers.some((header) => SLOT_ALIASES[slot].some((alias) => header.includes(alias)))
}

function resolveSlot(text: string): Slot | null {
  const value = text.trim()
  if (!value) return null
  return SLOTS.find((slot) => SLOT_ALIASES[slot].some((alias) => value === alias)) ?? null
}

function parseNumber(text: string): number {
  const cleaned = text.replace(/[,_\s¥￥]/g, '')
  const match = /-?\d+(?:\.\d+)?/.exec(cleaned)
  return match ? Number(match[0]) : Number.NaN
}

function toId(text: string): number | null {
  const value = parseNumber(text)
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : null
}

/** 主词条表：含「部位」列；副词条表：含 key 与 ID 但没有部位列 */
function isMainTable(table: MarkdownTable): boolean {
  return table.headers.some((header) => header.trim() === '部位')
}

function isSubTable(table: MarkdownTable): boolean {
  if (isMainTable(table)) return false
  const hasKey = table.headers.some((header) => /^key$/i.test(header.trim()))
  const hasId = table.headers.some((header) => /^(id|词条id)$/i.test(header.trim()))
  return hasKey && hasId
}

function isRelicTable(table: MarkdownTable): boolean {
  const hasName = table.headers.some((header) => /套装|名称|name/i.test(header))
  const slotColumns = SLOTS.filter((slot) => headerHasSlot(table, slot))
  return hasName && slotColumns.length > 0
}

function readMainAffixes(table: MarkdownTable, issues: DataIssue[]): MainAffix[] {
  const mains: MainAffix[] = []
  table.rows.forEach((row, index) => {
    const label = `主词条表第 ${index + 1} 行`
    const key = pickCell(row, ['key', '键', '标识'])
    const name = pickCell(row, ['名称', '名字', 'name']) || key
    const slot = resolveSlot(pickCell(row, ['部位', '位置', 'slot']))
    if (!slot) {
      issues.push({ level: 'error', message: `${label}「${name || key}」部位无法识别，已跳过` })
      return
    }
    if (!key) {
      issues.push({ level: 'error', message: `${label} 缺少 key 列内容，已跳过` })
      return
    }
    const id = toId(pickCell(row, ['ID', 'id', '词条ID']))
    if (id === null) {
      issues.push({ level: 'error', message: `${label}「${name}」缺少有效 ID，已跳过` })
      return
    }
    mains.push({ slot, key, name, id })
  })
  return mains
}

function readSubAffixes(table: MarkdownTable, issues: DataIssue[]): SubAffix[] {
  const subs: SubAffix[] = []
  table.rows.forEach((row, index) => {
    const label = `副词条表第 ${index + 1} 行`
    const key = pickCell(row, ['key', '键', '标识'])
    if (!key) {
      issues.push({ level: 'error', message: `${label} 缺少 key 列内容，已跳过` })
      return
    }
    const name = pickCell(row, ['名称', '名字', 'name']) || key
    const id = toId(pickCell(row, ['ID', 'id', '词条ID']))
    if (id === null) {
      issues.push({ level: 'error', message: `${label}「${name}」缺少有效 ID，已跳过` })
      return
    }
    subs.push({ key, name, id })
  })
  return subs
}

export function parseAffixes(markdown: string): ParsedAffixes {
  const issues: DataIssue[] = []
  const tables = parseMarkdownTables(markdown)
  const mains: MainAffix[] = []
  const subs: SubAffix[] = []

  if (tables.length === 0) {
    issues.push({ level: 'error', message: 'affixes.md 中未解析到任何 Markdown 表格' })
  }

  for (const table of tables) {
    if (isMainTable(table)) mains.push(...readMainAffixes(table, issues))
    else if (isSubTable(table)) subs.push(...readSubAffixes(table, issues))
  }

  if (mains.length === 0 && subs.length === 0 && tables.length > 0) {
    issues.push({
      level: 'error',
      message: 'affixes.md 表格结构无法识别：主词条表需含「部位 / key / ID」，副词条表需含「key / ID」',
    })
  }

  return { mains, subs, issues }
}

export function parseRelics(markdown: string): ParsedRelics {
  const issues: DataIssue[] = []
  const sets: RelicSet[] = []
  const tables = parseMarkdownTables(markdown)
  const relicTables = tables.filter((table) => isRelicTable(table))

  if (tables.length === 0) {
    issues.push({ level: 'error', message: 'relics.md 中未解析到任何 Markdown 表格' })
    return { sets, issues }
  }
  if (relicTables.length === 0) {
    issues.push({
      level: 'error',
      message: 'relics.md 表头需包含「套装名称」与部位列（头 / 手 / 躯干 / 脚 / 球 / 绳）',
    })
    return { sets, issues }
  }

  for (const table of relicTables) {
    for (const slot of SLOTS) {
      if (!headerHasSlot(table, slot)) {
        issues.push({
          level: 'error',
          message: `relics.md 表头缺少数位列：${slot}（${SLOT_LABEL[slot]}）`,
        })
      }
    }

    table.rows.forEach((row, index) => {
      const label = `套装表第 ${index + 1} 行`
      const name = pickCell(row, ['套装名称', '套装', '名称', 'name'])
      if (!name) {
        issues.push({ level: 'error', message: `${label} 缺少套装名称，已跳过` })
        return
      }
      const slots = {} as Record<Slot, number | null>
      const missing: Slot[] = []
      for (const slot of SLOTS) {
        const cell = slotCell(row, slot)
        const id = cell && cell !== '-' && cell !== '—' && cell !== '/' ? toId(cell) : null
        slots[slot] = id && id > 0 ? id : null
        if (slots[slot] === null) missing.push(slot)
      }
      const missingOuter = OUTER_SLOTS.filter((slot) => slots[slot] === null)
      const missingInner = INNER_SLOTS.filter((slot) => slots[slot] === null)
      const hasOuter = missingOuter.length < OUTER_SLOTS.length
      const hasInner = missingInner.length < INNER_SLOTS.length

      if (!hasOuter && !hasInner) {
        issues.push({
          level: 'warn',
          message: `${label}「${name}」6 个部位均为占位符（-），暂无可选部位，待补录`,
        })
      } else if (hasOuter && hasInner) {
        issues.push({
          level: 'warn',
          message: `${label}「${name}」同时出现外圈与内圈部位，疑似数据错误；缺少部位 ID：${missing.join('、')}`,
        })
      } else if (hasOuter && missingOuter.length > 0) {
        issues.push({
          level: 'warn',
          message: `${label}「${name}」缺少部位 ID：${missingOuter.join('、')}`,
        })
      } else if (hasInner && missingInner.length > 0) {
        issues.push({
          level: 'warn',
          message: `${label}「${name}」缺少部位 ID：${missingInner.join('、')}`,
        })
      }
      sets.push({ name, slots })
    })
  }

  return { sets, issues }
}
