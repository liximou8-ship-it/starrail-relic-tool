import { SLOTS, SLOT_LABEL, type AffixData, type DataIssue, type RelicSet, type Slot } from './data'

interface MainSpecEntry {
  slot: Slot
  key: string
  name: string
}

/**
 * 五星遗器主词条规范：28 条「部位 × 词条」组合
 * 头 1 / 手 1 / 躯干 7 / 脚 4 / 球 10 / 绳 5
 * 注意 LunarCore 主词条 ID 按部位独立编号，同名 key 在不同部位视为不同记录。
 */
export const MAIN_SPEC: MainSpecEntry[] = [
  { slot: '头', key: 'hp_flat', name: '生命值' },
  { slot: '手', key: 'atk_flat', name: '攻击力' },
  { slot: '躯干', key: 'hp_pct', name: '生命值%' },
  { slot: '躯干', key: 'atk_pct', name: '攻击力%' },
  { slot: '躯干', key: 'def_pct', name: '防御力%' },
  { slot: '躯干', key: 'cr', name: '暴击率%' },
  { slot: '躯干', key: 'cd', name: '暴击伤害%' },
  { slot: '躯干', key: 'heal', name: '治疗量加成%' },
  { slot: '躯干', key: 'ehr', name: '效果命中%' },
  { slot: '脚', key: 'hp_pct', name: '生命值%' },
  { slot: '脚', key: 'atk_pct', name: '攻击力%' },
  { slot: '脚', key: 'def_pct', name: '防御力%' },
  { slot: '脚', key: 'spd', name: '速度' },
  { slot: '球', key: 'hp_pct', name: '生命值%' },
  { slot: '球', key: 'atk_pct', name: '攻击力%' },
  { slot: '球', key: 'def_pct', name: '防御力%' },
  { slot: '球', key: 'phys', name: '物理属性伤害提高%' },
  { slot: '球', key: 'fire', name: '火属性伤害提高%' },
  { slot: '球', key: 'ice', name: '冰属性伤害提高%' },
  { slot: '球', key: 'lightning', name: '雷属性伤害提高%' },
  { slot: '球', key: 'wind', name: '风属性伤害提高%' },
  { slot: '球', key: 'quantum', name: '量子属性伤害提高%' },
  { slot: '球', key: 'imaginary', name: '虚数属性伤害提高%' },
  { slot: '绳', key: 'be', name: '击破特攻%' },
  { slot: '绳', key: 'err', name: '能量恢复效率%' },
  { slot: '绳', key: 'hp_pct', name: '生命值%' },
  { slot: '绳', key: 'atk_pct', name: '攻击力%' },
  { slot: '绳', key: 'def_pct', name: '防御力%' },
]

/** 五星副词条规范：12 种，全局通用，ID 1~12 */
export const SUB_SPEC: { key: string; name: string }[] = [
  { key: 'hp_flat', name: '生命值' },
  { key: 'atk_flat', name: '攻击力' },
  { key: 'def_flat', name: '防御力' },
  { key: 'hp_pct', name: '生命值%' },
  { key: 'atk_pct', name: '攻击力%' },
  { key: 'def_pct', name: '防御力%' },
  { key: 'spd', name: '速度' },
  { key: 'cr', name: '暴击率%' },
  { key: 'cd', name: '暴击伤害%' },
  { key: 'ehr', name: '效果命中%' },
  { key: 'res', name: '效果抵抗%' },
  { key: 'be', name: '击破特攻%' },
]

export const EXPECTED_MAIN_COUNT = MAIN_SPEC.length
export const EXPECTED_SUB_COUNT = SUB_SPEC.length

/** 各部位必需的五星主词条数量 */
export const EXPECTED_SLOT_COUNTS: Record<Slot, number> = {
  头: 1,
  手: 1,
  躯干: 7,
  脚: 4,
  球: 10,
  绳: 5,
}

export interface ValidationReport {
  setCount: number
  mainCount: number
  mainExpected: number
  subCount: number
  subExpected: number
  slotCounts: Record<Slot, number>
  slotExpected: Record<Slot, number>
  issues: DataIssue[]
  errorCount: number
  warnCount: number
  ok: boolean
}

function mainPairLabel(slot: Slot, key: string): string {
  return `${slot} · ${key}`
}

function checkRelicSets(sets: RelicSet[], issues: DataIssue[]) {
  if (sets.length === 0) {
    issues.push({ level: 'error', message: 'relics.md 未解析到任何套装数据' })
    return
  }

  const owners = new Map<number, { set: string; slots: Slot[] }[]>()

  for (const set of sets) {
    const used = new Map<number, Slot[]>()
    for (const slot of SLOTS) {
      const id = set.slots[slot]
      if (id === null) continue
      const slots = used.get(id) ?? []
      slots.push(slot)
      used.set(id, slots)

      const list = owners.get(id) ?? []
      list.push({ set: set.name, slots })
      owners.set(id, list)
    }
    for (const [id, slots] of used) {
      if (slots.length > 1) {
        issues.push({
          level: 'error',
          message: `「${set.name}」内部部位 ID 重复：${id}（${slots.join('、')}）`,
        })
      }
    }
  }

  const duplicated: string[] = []
  for (const [id, list] of owners) {
    const names = Array.from(new Set(list.map((item) => item.set)))
    if (names.length > 1) duplicated.push(`ID ${id} 同时出现在「${names.join('」「')}」`)
  }
  if (duplicated.length > 0) {
    issues.push({
      level: 'warn',
      message: `跨套装重复部位 ID（${duplicated.length} 处）：${duplicated.slice(0, 6).join('；')}${
        duplicated.length > 6 ? ' 等' : ''
      }`,
    })
  }
}

function checkMainAffixes(mains: AffixData['mains'], issues: DataIssue[]) {
  const byPair = new Map<string, AffixData['mains'][number]>()
  const byId = new Map<string, string>()

  for (const main of mains) {
    const pair = `${main.slot}\u0000${main.key}`
    const existed = byPair.get(pair)
    if (existed) {
      issues.push({
        level: 'error',
        message: `主词条重复：${main.slot} 部位的 key=${main.key}（${existed.name} / ${main.name}）`,
      })
    } else {
      byPair.set(pair, main)
    }
    const idKey = `${main.slot}\u0000${main.id}`
    const idOwner = byId.get(idKey)
    if (idOwner) {
      issues.push({
        level: 'error',
        message: `${main.slot} 部位主词条 ID ${main.id} 重复：${idOwner} / ${main.name}`,
      })
    } else {
      byId.set(idKey, main.name)
    }
  }

  for (const spec of MAIN_SPEC) {
    if (!byPair.has(`${spec.slot}\u0000${spec.key}`)) {
      issues.push({
        level: 'error',
        message: `缺少主词条：${spec.slot} · ${spec.name}（key=${spec.key}）`,
      })
    }
  }

  const specPairs = new Set(MAIN_SPEC.map((spec) => `${spec.slot}\u0000${spec.key}`))
  for (const main of mains) {
    if (!specPairs.has(`${main.slot}\u0000${main.key}`)) {
      issues.push({
        level: 'warn',
        message: `非标准主词条：${mainPairLabel(main.slot, main.key)}（${main.name}）`,
      })
    }
  }
}

function checkSubAffixes(subs: AffixData['subs'], issues: DataIssue[]) {
  const byKey = new Map<string, AffixData['subs'][number]>()
  const byId = new Map<number, string>()

  for (const sub of subs) {
    const existed = byKey.get(sub.key)
    if (existed) {
      issues.push({ level: 'error', message: `副词条 key 重复：${sub.key}（${existed.name} / ${sub.name}）` })
    } else {
      byKey.set(sub.key, sub)
    }
    const owner = byId.get(sub.id)
    if (owner) {
      issues.push({ level: 'error', message: `副词条 ID ${sub.id} 重复：${owner} / ${sub.name}` })
    } else {
      byId.set(sub.id, sub.name)
    }
  }

  for (const spec of SUB_SPEC) {
    if (!byKey.has(spec.key)) {
      issues.push({ level: 'error', message: `缺少副词条：${spec.name}（key=${spec.key}）` })
    }
  }

  const specKeys = new Set(SUB_SPEC.map((item) => item.key))
  for (const sub of subs) {
    if (!specKeys.has(sub.key)) {
      issues.push({ level: 'warn', message: `非标准副词条：${sub.name}（key=${sub.key}）` })
    }
  }
}

export function validateData(
  sets: RelicSet[],
  affixes: AffixData,
  parseIssues: DataIssue[] = [],
): ValidationReport {
  const issues: DataIssue[] = [...parseIssues]

  checkRelicSets(sets, issues)
  checkMainAffixes(affixes.mains, issues)
  checkSubAffixes(affixes.subs, issues)

  const mainPairs = new Set(
    affixes.mains
      .filter((main) => MAIN_SPEC.some((spec) => spec.slot === main.slot && spec.key === main.key))
      .map((main) => `${main.slot}\u0000${main.key}`),
  )
  const subKeys = new Set(
    affixes.subs.filter((sub) => SUB_SPEC.some((spec) => spec.key === sub.key)).map((sub) => sub.key),
  )

  const slotCounts = Object.fromEntries(
    SLOTS.map((slot) => [slot, affixes.mains.filter((main) => main.slot === slot).length]),
  ) as Record<Slot, number>

  for (const slot of SLOTS) {
    if (slotCounts[slot] < EXPECTED_SLOT_COUNTS[slot]) {
      issues.push({
        level: 'error',
        message: `${slot}（${SLOT_LABEL[slot]}）主词条数量不足：期望 ≥ ${EXPECTED_SLOT_COUNTS[slot]}，实际 ${slotCounts[slot]}`,
      })
    }
  }

  const errorCount = issues.filter((issue) => issue.level === 'error').length
  const warnCount = issues.length - errorCount

  return {
    setCount: sets.length,
    mainCount: mainPairs.size,
    mainExpected: EXPECTED_MAIN_COUNT,
    subCount: subKeys.size,
    subExpected: EXPECTED_SUB_COUNT,
    slotCounts,
    slotExpected: { ...EXPECTED_SLOT_COUNTS },
    issues,
    errorCount,
    warnCount,
    ok: errorCount === 0,
  }
}
