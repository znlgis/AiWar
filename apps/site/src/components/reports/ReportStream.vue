<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { store } from '../../store/game'
import { openOrderFor } from '../../store/game'

const ui = computed(() => store.ui!)
const filter = ref<'all' | 'important' | 'scout'>('all')
const list = computed(() => {
  const all = ui.value.reports
  if (filter.value === 'important') return all.filter(r => r.important)
  if (filter.value === 'scout') return all.filter(r => r.source === 'scout' || r.source === 'border')
  return all
})
// 新战报插在顶部：若用户正在往下翻旧报，内容会被整体顶走。插入后按「旧滚动位置 + 新增高度」补偿。
const feed = ref<HTMLElement | null>(null)
watch(() => ui.value.reports.length, async (next, prev) => {
  const el = feed.value
  if (!el || next <= (prev ?? 0)) return
  // 用户已经翻到底部时保持贴底；否则按「内容实际长高了多少」补回滚动位置，
  // 用每条的固定估算高度会在长文本战报上漂移。
  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24
  const before = el.scrollTop
  const beforeHeight = el.scrollHeight
  await nextTick()
  if (atBottom) el.scrollTop = el.scrollHeight
  else el.scrollTop = before + Math.max(0, el.scrollHeight - beforeHeight)
})
const sourceIcon: Record<string, string> = {
  scout: '候', border: '亭', deserter: '卒', merchant: '商', envoy: '使', court: '廷', counsel: '谋', note: '报',
}
const skillLabel: Record<string, string> = { reinforce: '增援', logistics: '粮道', weather: '天时', morale: '军心', intent: '动向' }
const leadStatus: Record<string, string> = { unverified: '待核', confirmed: '已核实', refuted: '已查明不实', expired: '已过时', inconclusive: '核验难定' }
const visibleLeads = computed(() => [...ui.value.intelLeads].filter(l => l.arriveTick <= ui.value.tick).sort((a, b) => b.arriveTick - a.arriveTick))
function canVerify(city: string): boolean {
  const c = ui.value.cities.find(x => x.id === city)
  return !!c && c.known
}
function askVerify(city: string): void { openOrderFor('scout', city) }
</script>

<template>
  <section class="report-panel">
    <header class="panel-head">
      <h2>前线战报</h2>
      <div class="filters">
        <!-- 筛选是三选一的开关组：只靠底色变化，读屏软件听不出当前选中哪个 -->
        <button :class="{ on: filter === 'all' }" :aria-pressed="filter === 'all'" @click="filter = 'all'">全部</button>
        <button :class="{ on: filter === 'important' }" :aria-pressed="filter === 'important'" @click="filter = 'important'">要报</button>
        <button :class="{ on: filter === 'scout' }" :aria-pressed="filter === 'scout'" @click="filter = 'scout'">斥候</button>
      </div>
    </header>
    <section v-if="visibleLeads.length" class="intel-box" aria-label="待核与已核情报线索">
      <details>
        <summary>研判线索 <b>{{ visibleLeads.filter(l => l.status === 'unverified').length }}</b> 待核 · {{ visibleLeads.length }} 条在案</summary>
        <div class="intel-list">
          <article v-for="l in visibleLeads" :key="l.id" class="lead" :data-status="l.status">
            <div class="lead-meta"><span class="lead-kind">{{ skillLabel[l.skill] ?? '传闻' }}</span><span>{{ l.place }}</span><span>送达 第{{ l.arriveTick + 1 }}日</span><em>{{ leadStatus[l.status] }}</em></div>
            <p>{{ l.text }}</p>
            <small v-if="l.status === 'confirmed' || l.status === 'refuted' || l.status === 'inconclusive'">{{ l.finding }}</small>
            <div class="lead-foot">
              <span v-if="l.status === 'unverified'">须于第{{ l.expiresTick + 1 }}日前核实</span>
              <span v-else-if="l.status === 'expired'">线索已过时，仅供回看</span>
              <span v-else-if="l.status === 'inconclusive'">核验难以确认，未计入研判</span>
              <button v-if="l.status === 'unverified' && canVerify(l.city)" type="button" class="lead-btn" @click="askVerify(l.city)">派兵侦察 {{ l.place }} 核验</button>
            </div>
          </article>
        </div>
      </details>
    </section>
    <div ref="feed" class="feed scroll hide-scroll" role="log" aria-live="polite" aria-relevant="additions" aria-label="前线战报流">
      <article v-for="r in list" :key="r.id" class="report" :class="{ important: r.important }">
        <div class="meta">
          <span class="source" :data-source="r.source">{{ sourceIcon[r.source] ?? '报' }} · {{ r.sourceName }}</span>
          <span class="place">{{ r.place }}</span>
          <span class="time">发出 第{{ r.tick + 1 }}日<template v-if="r.arriveTick > r.tick"> · 送达 第{{ r.arriveTick + 1 }}日</template></span>
        </div>
        <p class="text">{{ r.text }}</p>
        <div class="foot">
          <span class="conf" :data-conf="r.confidence">{{ r.confidenceText }}</span>
          <span v-if="r.important" class="tag">要报</span>
        </div>
      </article>
      <p v-if="list.length === 0" class="empty">暂无战报。推演开始后，前线消息会陆续送达。</p>
    </div>
  </section>
</template>

<style scoped>
.report-panel { display: flex; flex-direction: column; height: 100%; background: #fffdf8; border-left: 1px solid var(--line); min-height: 0; }
.panel-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 10px; border-bottom: 1px solid var(--line); }
.panel-head h2 { font-size: 15px; letter-spacing: 0.08em; }
.filters { display: flex; gap: 4px; }
.filters button {
  border: 1px solid transparent; background: transparent; color: var(--ink-3); font-size: 12px; padding: 4px 8px; border-radius: 6px;
  /* 手机上这排只有 26px 高，点不准；与顶栏 .ctl 用同一个下限（见 BattleView） */
  min-height: 32px; display: inline-flex; align-items: center; justify-content: center;
}
.filters button.on { border-color: var(--line-2); color: var(--ink); background: var(--paper-2); }
.feed { padding: 10px 12px 20px; flex: 1; }
.intel-box { border-bottom: 1px solid var(--line); background: var(--paper-2); }
.intel-box summary { min-height: 36px; display: flex; align-items: center; gap: 4px; padding: 7px 14px; font-size: 12px; color: var(--ink-2); cursor: pointer; }
.intel-box summary b { color: var(--seal); }
.intel-list { max-height: 196px; overflow-y: auto; padding: 0 12px 8px; display: flex; flex-direction: column; gap: 5px; }
.lead { border: 1px solid var(--line); border-radius: 7px; padding: 6px 8px; background: #fffdf8; }
.lead[data-status="confirmed"] { border-left: 3px solid #3f6b46; }
.lead[data-status="refuted"] { border-left: 3px solid #8a3b3b; opacity: .78; }
.lead[data-status="expired"] { opacity: .62; }
.lead-meta { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; font-size: 10.5px; color: var(--ink-3); }
.lead-kind { color: var(--ink-2); border: 1px solid var(--line-2); border-radius: 3px; padding: 0 4px; }
.lead-meta em { margin-left: auto; font-style: normal; color: var(--ink-2); }
.lead p { margin: 4px 0 3px; font-size: 12px; line-height: 1.65; color: #2a2c30; }
.lead small { display: block; color: #3f6b46; font-size: 11px; line-height: 1.6; }
.lead-foot { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 4px; font-size: 10.5px; color: var(--ink-3); }
.lead-btn { min-height: 32px; border: 1px solid var(--ink-3); background: #fff; border-radius: 6px; padding: 4px 9px; font-size: 11px; color: var(--ink); }
.report { border-bottom: 1px solid var(--line); padding: 10px 4px 12px; }
.report.important .text { color: #7d2a1f; }
.meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 11px; color: var(--ink-3); align-items: center; }
.source { border: 1px solid var(--line-2); border-radius: 4px; padding: 1px 6px; color: var(--ink-2); background: var(--paper-2); }
.source[data-source="court"] { border-color: #b9a58e; color: #7a5a3a; }
.source[data-source="counsel"] { border-color: #a9b7a2; color: #4a6741; }
.place { color: var(--ink-2); }
.text { margin: 7px 0 8px; font-size: 13.5px; line-height: 1.7; color: #2a2c30; }
.foot { display: flex; gap: 8px; align-items: center; font-size: 11px; }
.conf[data-conf="high"] { color: #3f6b46; }
.conf[data-conf="mid"] { color: #7a6a3a; }
.conf[data-conf="low"] { color: #8a3b3b; }
.tag { color: var(--seal); border: 1px solid currentColor; border-radius: 3px; padding: 0 4px; font-size: 10px; }
.empty { color: var(--ink-3); font-size: 13px; padding: 24px 8px; text-align: center; }
@media (max-width: 860px) { .report-panel { border-left: none; border-top: 1px solid var(--line); } }
</style>
