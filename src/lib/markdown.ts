/**
 * 极简 Markdown 表格解析器：只做本项目需要的事情。
 * - 按标题切分区块，跳过 `>` 引用/注释行
 * - 跳过 `| --- |` 分隔行
 * - 首行作为表头，其余作为数据行
 */
export type MarkdownRow = Record<string, string>

export interface MarkdownTable {
  section: string
  headers: string[]
  rows: MarkdownRow[]
}

function cleanCell(text: string): string {
  return text
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/\\\|/g, '|')
    .trim()
}

function splitCells(line: string): string[] {
  let source = line.trim()
  if (source.startsWith('|')) source = source.slice(1)
  if (source.endsWith('|')) source = source.slice(0, -1)
  return source.split('|').map(cleanCell)
}

function isSeparatorRow(cells: string[]): boolean {
  if (cells.length === 0) return false
  return cells.every((cell) => cell === '' || /^:?-{2,}:?$/.test(cell))
}

export function parseMarkdownTables(markdown: string): MarkdownTable[] {
  const tables: MarkdownTable[] = []
  let section = ''
  let buffer: string[][] = []

  const flush = () => {
    if (buffer.length === 0) return
    const [headerRow, ...rest] = buffer
    const headers = headerRow.map((header) => header.trim())
    const rows: MarkdownRow[] = rest
      .filter((cells) => cells.some((cell) => cell !== ''))
      .map((cells) => {
        const row: MarkdownRow = {}
        headers.forEach((header, index) => {
          if (header) row[header] = (cells[index] ?? '').trim()
        })
        return row
      })
    tables.push({ section, headers, rows })
    buffer = []
  }

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim()
    const heading = /^#{1,6}\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      section = heading[1].trim()
      continue
    }
    if (line.startsWith('>')) continue
    if (!line.startsWith('|')) {
      flush()
      continue
    }
    const cells = splitCells(line)
    if (isSeparatorRow(cells)) continue
    buffer.push(cells)
  }
  flush()

  return tables
}
