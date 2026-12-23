<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import StatusBar from './components/StatusBar.vue'
import {
  availableSlots,
  parseAffixes,
  parseRelics,
  type DataIssue,
  type MainAffix,
  type RelicSet,
  type Slot,
  type SubAffix,
} from './lib/data'
import { rollEnhanceCounts, sampleUniform } from './lib/engine'
import { validateData } from './lib/validate'
import { loadSources } from './lib/source'

/* ---------------------------------- 数据 ---------------------------------- */

const data = reactive({
  sets: [] as RelicSet[],
  mains: [] as MainAffix[],
  subs: [] as SubAffix[],
})

const sources = reactive({ relics: '', affixes: '' })
const parseIssues = ref<DataIssue[]>([])
const loadedFromDisk = ref(false)

const report = computed(() =>
  validateData(data.sets, { mains: data.mains, subs: data.subs }, parseIssues.value),
)

const sourceLabel = computed(() =>
  loadedFromDisk.value ? './data/relics.md · ./data/affixes.md' : '构建时内联的默认数据副本',
)

/* ---------------------------------- 表单 ---------------------------------- */

interface SubRow {
  key: string
  count: number
}

const form = reactive({
  setName: '',
  slot: '' as Slot | '',
  mainKey: '',
  rows: [
    { key: '', count: 1 },
    { key: '', count: 1 },
    { key: '', count: 1 },
    { key: '', count: 1 },
  ] as SubRow[],
})

const currentSet = computed(() => data.sets.find((item) => item.name === form.setName) ?? null)

const mainOptions = computed<MainAffix[]>(() =>
  form.slot ? data.mains.filter((main) => main.slot === form.slot) : [],
)

const currentMain = computed(() => mainOptions.value.find((main) => main.key === form.mainKey) ?? null)

const itemId = computed<number | null>(() => {
  if (!currentSet.value || !form.slot) return null
  return currentSet.value.slots[form.slot]
})

/** 仅保留当前套装存在有效 ID 的部位 */
const slotsOfSet = computed<Slot[]>(() => availableSlots(currentSet.value))

/* --------------------------------- 级联规则 -------------------------------- */

function clearRows() {
  form.rows.forEach((row) => {
    row.key = ''
    row.count = 1
  })
}

function onSetChange(value: string) {
  if (value === form.setName) return
  form.setName = value
  form.slot = ''
  form.mainKey = ''
  clearRows()
}

function onSlotChange(value: string) {
  const slot = value as Slot | ''
  if (slot === form.slot) return
  form.slot = slot
  form.mainKey = ''
  clearRows()
  const options = mainOptions.value
  if (options.length === 1) form.mainKey = options[0].key
}

function onMainChange(value: string) {
  if (value === form.mainKey) return
  form.mainKey = value
  clearRows()
}

function rowOptions(index: number): SubAffix[] {
  const current = form.rows[index]?.key ?? ''
  const blocked = new Set<string>()
  if (form.mainKey) blocked.add(form.mainKey)
  form.rows.forEach((row, i) => {
    if (i !== index && row.key) blocked.add(row.key)
  })
  return data.subs.filter((sub) => sub.key === current || !blocked.has(sub.key))
}

function onRowKeyChange(index: number, value: string) {
  const row = form.rows[index]
  if (!row || row.key === value) return
  row.key = value
  row.count = 1
}

function onRowCountChange(index: number, value: number) {
  const row = form.rows[index]
  if (!row || row.count === value) return
  row.count = value
}

const allRowsChosen = computed(() => form.rows.every((row) => Boolean(row.key)))

const rowsValid = computed(() => {
  const keys = form.rows.map((row) => row.key)
  if (keys.some((key) => !key)) return false
  if (new Set(keys).size !== keys.length) return false
  if (form.mainKey && keys.includes(form.mainKey)) return false
  const ids = new Set(data.subs.map((sub) => sub.key))
  if (keys.some((key) => !ids.has(key))) return false
  return form.rows.every((row) => Number.isInteger(row.count) && row.count >= 1 && row.count <= 6)
})

const canGenerate = computed(() => Boolean(itemId.value && currentMain.value && rowsValid.value))

/* --------------------------------- 随机规则 -------------------------------- */

function randomizeSubs() {
  if (!form.mainKey) return
  const pool = data.subs.filter((sub) => sub.key !== form.mainKey)
  const picked = sampleUniform(pool, form.rows.length)
  form.rows.forEach((row, index) => {
    row.key = picked[index]?.key ?? ''
    row.count = 1
  })
}

function randomizeCounts() {
  if (!allRowsChosen.value) return
  const counts = rollEnhanceCounts(form.rows.length)
  form.rows.forEach((row, index) => {
    row.count = counts[index] ?? 1
  })
}

/* --------------------------------- 指令生成 -------------------------------- */

const generated = ref('')
const copied = ref(false)
let copiedTimer = 0

watch(
  form,
  () => {
    generated.value = ''
    copied.value = false
  },
  { deep: true },
)

function subAffixId(key: string): number | null {
  const definition = data.subs.find((sub) => sub.key === key)
  return definition ? definition.id : null
}

function generate() {
  if (!canGenerate.value || !currentMain.value || !itemId.value) return
  const pairs = form.rows.map((row) => `${subAffixId(row.key)}:${row.count}`).join(' ')
  generated.value = `/give ${itemId.value} s${currentMain.value.id} ${pairs} lv15 -maxsteps`
  copied.value = false
}

async function copyCommand() {
  if (!generated.value) return
  const text = generated.value
  try {
    await navigator.clipboard.writeText(text)
    flashCopied()
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    if (ok) flashCopied()
  }
}

function flashCopied() {
  copied.value = true
  window.clearTimeout(copiedTimer)
  copiedTimer = window.setTimeout(() => {
    copied.value = false
  }, 1600)
}

/* --------------------------------- 数据加载 -------------------------------- */

function applySources(relicsMd: string, affixesMd: string) {
  const parsedRelics = parseRelics(relicsMd)
  const parsedAffixes = parseAffixes(affixesMd)
  const issues = [...parsedRelics.issues, ...parsedAffixes.issues]

  if (
    parsedRelics.sets.length === 0 &&
    parsedAffixes.mains.length === 0 &&
    parsedAffixes.subs.length === 0
  ) {
    parseIssues.value = issues
    return
  }

  data.sets = parsedRelics.sets
  data.mains = parsedAffixes.mains
  data.subs = parsedAffixes.subs
  parseIssues.value = issues
  sources.relics = relicsMd
  sources.affixes = affixesMd
  form.setName = ''
  form.slot = ''
  form.mainKey = ''
  clearRows()
}

async function loadDefaultSources() {
  const loaded = await loadSources()
  loadedFromDisk.value = loaded.fromDisk
  applySources(loaded.relics, loaded.affixes)
}

onMounted(() => {
  void loadDefaultSources()
})

const fileInput = ref<HTMLInputElement | null>(null)

function triggerUpload() {
  fileInput.value?.click()
}

async function onFilesSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return

  let relicsMd = ''
  let affixesMd = ''
  for (const file of files) {
    const text = await file.text()
    if (/套装名称|遗器套装/.test(text) || /relics\.md$/i.test(file.name)) relicsMd = text
    else affixesMd = text
  }
  if (!relicsMd && !affixesMd) return

  applySources(relicsMd || sources.relics, affixesMd || sources.affixes)
}
</script>

<template>
  <div class="min-h-screen">
    <header class="border-b border-white/[0.06]">
      <div class="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <h1 class="text-[16px] font-medium text-slate-100">遗器工坊</h1>
        <div class="flex items-center gap-2">
          <button class="btn" @click="triggerUpload">重新导入 .md 数据</button>
          <button class="btn btn-ghost" @click="loadDefaultSources">恢复默认数据</button>
          <input
            ref="fileInput"
            type="file"
            accept=".md,.markdown,text/markdown,text/plain"
            multiple
            hidden
            aria-hidden="true"
            tabindex="-1"
            class="hidden"
            style="display: none"
            @change="onFilesSelected"
          />
        </div>
      </div>
    </header>

    <StatusBar :report="report" :source-label="sourceLabel" />

    <main class="mx-auto max-w-3xl px-5 py-6">
      <section class="panel p-5">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1.5 block text-[12px] text-slate-400">1. 遗器套装</span>
            <select
              class="select-native"
              :value="form.setName"
              @change="onSetChange(($event.target as HTMLSelectElement).value)"
            >
              <option value="">请选择套装</option>
              <option v-for="set in data.sets" :key="set.name" :value="set.name">
                {{ set.name }}
              </option>
            </select>
          </label>

          <label class="block">
            <span class="mb-1.5 block text-[12px] text-slate-400">2. 部位</span>
            <select
              class="select-native"
              :value="form.slot"
              :disabled="!form.setName || slotsOfSet.length === 0"
              @change="onSlotChange(($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ slotsOfSet.length === 0 ? '暂无可选部位' : '请选择部位' }}</option>
              <option v-for="slot in slotsOfSet" :key="slot" :value="slot">
                {{ slot }}
              </option>
            </select>
          </label>
        </div>

        <label class="mt-4 block">
          <span class="mb-1.5 block text-[12px] text-slate-400">3. 主词条</span>
          <select
            class="select-native"
            :value="form.mainKey"
            :disabled="!form.slot || mainOptions.length === 0"
            @change="onMainChange(($event.target as HTMLSelectElement).value)"
          >
            <option value="">请选择主词条</option>
            <option v-for="main in mainOptions" :key="main.key" :value="main.key">
              {{ main.name }}
            </option>
          </select>
        </label>

        <div class="mt-5">
          <span class="mb-1.5 block text-[12px] text-slate-400">4. 副词条与词条数</span>

          <div class="mb-1 flex items-center gap-2 px-0.5 text-[11px] text-slate-500">
            <span class="flex-1">副词条</span>
            <span class="w-24 text-center">词条数</span>
          </div>

          <div class="space-y-2">
            <div v-for="(row, index) in form.rows" :key="index" class="flex items-center gap-2">
              <select
                class="select-native flex-1"
                :value="row.key"
                :disabled="!form.mainKey"
                @change="onRowKeyChange(index, ($event.target as HTMLSelectElement).value)"
              >
                <option value="">请选择副词条</option>
                <option v-for="option in rowOptions(index)" :key="option.key" :value="option.key">
                  {{ option.name }}
                </option>
              </select>

              <select
                class="select-native w-24 text-center"
                :value="row.count"
                :disabled="!row.key"
                @change="onRowCountChange(index, Number(($event.target as HTMLSelectElement).value))"
              >
                <option v-for="n in 6" :key="n" :value="n">{{ n }}</option>
              </select>
            </div>
          </div>

          <div class="mt-3 flex flex-wrap gap-2">
            <button class="btn" :disabled="!form.mainKey" @click="randomizeSubs">随机初始副词条</button>
            <button class="btn" :disabled="!allRowsChosen" @click="randomizeCounts">随机强化次数</button>
          </div>
        </div>

        <div class="divider my-5" />

        <div class="flex gap-2">
          <button class="btn btn-gold flex-1" :disabled="!canGenerate" @click="generate">
            生成指令
          </button>
          <button class="btn flex-1" :disabled="!generated" @click="copyCommand">
            {{ copied ? '已复制' : '复制指令' }}
          </button>
        </div>

        <textarea
          readonly
          spellcheck="false"
          :value="generated"
          placeholder="点击「生成指令」后，完整指令将显示在这里"
          class="field mt-3 h-24 resize-none font-mono text-[12.5px] leading-relaxed"
          :class="generated ? 'text-jade' : ''"
        />
      </section>
    </main>
  </div>
</template>
