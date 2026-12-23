import relicsDefault from '../../data/relics.md?raw'
import affixesDefault from '../../data/affixes.md?raw'

export interface RawSources {
  relics: string
  affixes: string
  /** 是否成功从 ./data/*.md 读取（而非构建时内联的默认副本） */
  fromDisk: boolean
}

export const DEFAULT_SOURCES: RawSources = {
  relics: relicsDefault,
  affixes: affixesDefault,
  fromDisk: false,
}

async function tryFetch(path: string): Promise<string | null> {
  try {
    const response = await fetch(path, { cache: 'no-store' })
    if (!response.ok) return null
    const text = await response.text()
    return text.trim().length > 0 ? text : null
  } catch {
    return null
  }
}

/** 优先读取运行时 ./data/*.md（可直接改文件刷新），失败时回退到构建内联副本（支持 file:// 打开） */
export async function loadSources(): Promise<RawSources> {
  const [relics, affixes] = await Promise.all([
    tryFetch('./data/relics.md'),
    tryFetch('./data/affixes.md'),
  ])
  if (!relics || !affixes) {
    return {
      relics: relics ?? DEFAULT_SOURCES.relics,
      affixes: affixes ?? DEFAULT_SOURCES.affixes,
      fromDisk: Boolean(relics && affixes),
    }
  }
  return { relics, affixes, fromDisk: true }
}
