<script setup lang="ts">
import { computed, ref } from 'vue'
import { SLOTS } from '../lib/data'
import type { ValidationReport } from '../lib/validate'

const props = defineProps<{
  report: ValidationReport
  sourceLabel: string
}>()

const expanded = ref(false)

const tone = computed(() => {
  if (props.report.errorCount > 0) return 'error'
  if (props.report.warnCount > 0) return 'warn'
  return 'ok'
})

const summary = computed(
  () =>
    `已加载 ${props.report.setCount} 套遗器 | 主词条 ${props.report.mainCount}/${props.report.mainExpected} | 副词条 ${props.report.subCount}/${props.report.subExpected}`,
)

const problemHeadline = computed(() => {
  const errors = props.report.issues.filter((issue) => issue.level === 'error')
  const first = errors[0] ?? props.report.issues[0]
  return first ? first.message : ''
})

const shownIssues = computed(() => props.report.issues.slice(0, 30))

const slotLine = computed(() =>
  SLOTS.map((slot) => `${slot} ${props.report.slotCounts[slot]}/${props.report.slotExpected[slot]}`).join(
    ' · ',
  ),
)

const toneClass = computed(() => {
  if (tone.value === 'error') return 'border-rose-500/30 bg-rose-500/[0.07]'
  if (tone.value === 'warn') return 'border-amber-500/30 bg-amber-500/[0.06]'
  return 'border-jade/25 bg-jade/[0.05]'
})

const dotClass = computed(() => {
  if (tone.value === 'error') return 'bg-rose-400'
  if (tone.value === 'warn') return 'bg-amber-400'
  return 'bg-jade'
})
</script>

<template>
  <div class="border-b transition-colors" :class="toneClass">
    <div class="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2">
      <span class="flex items-center gap-2">
        <span class="h-2 w-2 rounded-full" :class="dotClass" />
        <span class="text-[12px] font-medium" :class="tone === 'error' ? 'text-rose-200' : 'text-slate-200'">
          {{ summary }}
        </span>
      </span>

      <span class="text-[11px] text-slate-500">部位主词条 {{ slotLine }}</span>

      <span
        v-if="tone === 'error'"
        class="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-px text-[10px] text-rose-200"
        >校验未通过</span
      >
      <span
        v-else-if="tone === 'warn'"
        class="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-px text-[10px] text-amber-200"
        >{{ report.warnCount }} 项警告</span
      >

      <span v-if="tone !== 'ok'" class="min-w-0 flex-1 truncate text-[11px] text-slate-400">
        {{ problemHeadline }}
      </span>

      <button
        v-if="report.issues.length > 0"
        class="ml-auto shrink-0 text-[11px] text-slate-400 underline decoration-dotted underline-offset-2 transition hover:text-slate-100"
        @click="expanded = !expanded"
      >
        {{ expanded ? '收起' : `查看 ${report.issues.length} 条详情` }}
      </button>
    </div>

    <div v-if="expanded" class="mx-auto max-w-[1440px] px-5 pb-3">
      <ul class="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-white/[0.06] bg-ink-900/60 p-2">
        <li
          v-for="(issue, index) in shownIssues"
          :key="index"
          class="flex items-start gap-1.5 text-[11.5px] leading-relaxed"
        >
          <span
            class="mt-[3px] shrink-0 rounded px-1 py-px text-[9px]"
            :class="
              issue.level === 'error'
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-amber-500/20 text-amber-300'
            "
            >{{ issue.level === 'error' ? '错误' : '警告' }}</span
          >
          <span :class="issue.level === 'error' ? 'text-rose-100' : 'text-amber-100'">{{ issue.message }}</span>
        </li>
      </ul>
      <p v-if="report.issues.length > shownIssues.length" class="mt-1 text-[10.5px] text-slate-500">
        其余 {{ report.issues.length - shownIssues.length }} 条已省略
      </p>
      <p class="mt-1 text-[10.5px] text-slate-600">数据源：{{ sourceLabel }}</p>
    </div>
  </div>
</template>
