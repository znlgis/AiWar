<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { closeReplay, currentPack, replayCodeText, store } from '../store/game'
import MapStage from '../components/map/MapStage.vue'

const replay = computed(() => store.replay!)
const view = computed(() => replay.value.view)
const pack = computed(() => currentPack())
const index = ref(0)
const playing = ref(false)
const reveal = ref(false)
const copied = ref('')
let timer: number | null = null

const currentKnown = computed(() => view.value.known[index.value]!)
const currentFrame = computed(() => view.value.frames[index.value]!)
const currentTruth = computed(() => view.value.truth[index.value]!)
const lastIndex = computed(() => view.value.frames.length - 1)
const totalDays = computed(() => view.value.frames[view.value.frames.length - 1]?.tick ?? 0)
const stepLabel = computed(() => {
  const a = currentFrame.value.action
  if (!a) return '开局'
  if (a.kind === 'day') return '推进一日'
  if (a.kind === 'order') return '下达军令 · ' + (pack.value.tasks.find(t => t.id === a.task)?.label ?? a.task)
  if (a.kind === 'choice') {
    const node = pack.value.campaign.decisions.find(d => d.id === a.nodeId) ?? currentFrame.value.state.memoNodes?.[a.nodeId]
    const opt = node?.options.find(o => o.id === a.optionId)
    return '定策 · ' + (node?.title ?? a.nodeId) + ' — ' + (opt?.label ?? a.optionId)
  }
  return '逾时 · 依令而行'
})
const keyFrames = computed(() => view.value.frames.filter(f => f.action && (f.action.kind === 'choice' || f.action.kind === 'timeout')))
const decisionSteps = computed(() => keyFrames.value.map(f => f.index))
const orderRecords = computed(() => currentFrame.value.state.orderLog.slice(-12).reverse())
const verdictText = computed(() => {
  if (view.value.code.abandoned) return '弃局回放'
  const diffName = pack.value.difficulty[view.value.code.difficulty]?.name ?? view.value.code.difficulty
  if (currentFrame.value.state.over) return view.value.score ? '终局 · ' + view.value.score.endingTitle + ' · ' + view.value.score.grade : '终局'
  return diffName + '难度 · 当前帧第' + (currentKnown.value.tick + 1) + '日'
})
const confidenceName: Record<string, string> = { high: '可信度高', mid: '可信度中', low: '可信度低' }
const ANCIENT_SOURCE: Record<string, string> = { scout: '斥候', border: '边亭', deserter: '降卒', merchant: '商旅', envoy: '使节', court: '朝议', counsel: '军师', note: '军报' }
const MODERN_SOURCE: Record<string, string> = { scout: '侦察', border: '前沿', deserter: '俘供', merchant: '地方', envoy: '联络', court: '上级', counsel: '参谋', note: '通报' }
function sourceLabel(source: string): string {
  return (pack.value.meta.era && ['解放战争', '长征', '抗日战争', '近代'].includes(pack.value.meta.era) ? MODERN_SOURCE : ANCIENT_SOURCE)[source] ?? source
}
const taskName: Record<string, string> = { march: '行军', hold: '驻守', feint: '佯动', assault: '强攻', ambush: '设伏', pursue: '追击', retreat: '撤退', rest: '休整', forage: '征粮', scout: '侦察', cross: '渡河', defect: '策动起义', strike: '突击' }

function stopPlayback(): void {
  playing.value = false
  if (timer !== null) { window.clearInterval(timer); timer = null }
}
function go(next: number): void {
  index.value = Math.max(0, Math.min(lastIndex.value, next))
  if (index.value >= lastIndex.value) stopPlayback()
}
function togglePlayback(): void {
  if (playing.value) { stopPlayback(); return }
  if (index.value >= lastIndex.value) index.value = 0
  playing.value = true
  timer = window.setInterval(() => { go(index.value + 1) }, 700)
}
function jumpDecision(dir: 1 | -1): void {
  stopPlayback()
  const steps = decisionSteps.value
  const next = dir === 1 ? steps.find(i => i > index.value) : [...steps].reverse().find(i => i < index.value)
  if (next !== undefined) go(next)
}
watch(() => replay.value.view, () => { stopPlayback(); index.value = 0; reveal.value = false })
onBeforeUnmount(() => stopPlayback())

async function copyCode(): Promise<void> {
  try { await navigator.clipboard.writeText(replayCodeText()); copied.value = '已复制回放码' }
  catch { copied.value = '复制受限，请用“下载回放”' }
  window.setTimeout(() => { copied.value = '' }, 2600)
}
function downloadCode(): void {
  try {
    const blob = new Blob([replayCodeText()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'aiwar-' + view.value.code.packId + '.replay.json'
    a.click()
    URL.revokeObjectURL(url)
    copied.value = '已生成回放文件'
    window.setTimeout(() => { copied.value = '' }, 2600)
  } catch { copied.value = '下载失败，请改用复制回放码' }
}
</script>

<template>
  <main class="replay-page">
    <header class="topbar">
      <div class="title-group">
        <span class="kicker">战史回放 · 只读</span>
        <h1>{{ pack.meta.title }}</h1>
        <span class="muted">{{ verdictText }}</span>
      </div>
      <div class="head-actions">
        <button class="ctl" @click="copyCode">{{ copied || '复制回放码' }}</button>
        <button class="ctl" @click="downloadCode">下载回放</button>
        <button class="ctl primary" @click="closeReplay">退出回放</button>
      </div>
    </header>

    <p v-if="view.mismatch" class="notice">{{ view.mismatch }}</p>

    <div class="stage">
      <section class="map-col">
        <div class="map-box"><MapStage :ui="currentKnown" /></div>
        <p class="privacy">默认仅显示当时已知：军报按送达日进入，地图只保留当时认知的城邑与敌踪。回放不会改变进行中的存档。</p>
      </section>

      <section class="panel">
        <div class="status-row">
          <div><span class="label">当前帧</span><b>{{ currentKnown.date }}</b></div>
          <div class="right"><span class="label">动作</span><b>{{ stepLabel }}</b></div>
        </div>

        <div class="timeline">
          <input type="range" min="0" :max="lastIndex" :value="index" aria-label="回放进度" @input="go(Number(($event.target as HTMLInputElement).value))" @change="stopPlayback">
          <span class="muted">当前第{{ currentKnown.tick + 1 }}日 · 战至第{{ totalDays + 1 }}日 · 帧 {{ index + 1 }} / {{ view.frames.length }}</span>
        </div>

        <div class="controls">
          <button class="ctl" :disabled="index === 0" @click="go(0)">开头</button>
          <button class="ctl" :disabled="index === 0" @click="go(index - 1)">上一步</button>
          <button class="ctl primary" @click="togglePlayback">{{ playing ? '暂停' : '播放' }}</button>
          <button class="ctl" :disabled="index >= lastIndex" @click="go(index + 1)">下一步</button>
          <button class="ctl" :disabled="decisionSteps.length === 0" @click="jumpDecision(-1)">上个定策</button>
          <button class="ctl" :disabled="decisionSteps.length === 0" @click="jumpDecision(1)">下个定策</button>
        </div>

        <div class="tabs">
          <button :class="{ on: !reveal }" :aria-pressed="!reveal" @click="reveal = false">当时已知</button>
          <button :class="{ on: reveal }" :aria-pressed="reveal" @click="reveal = true">战后解密</button>
        </div>

        <div class="feed">
          <template v-if="!reveal">
            <p v-if="currentKnown.reports.length === 0" class="empty">此刻尚未收到军报。</p>
            <article v-for="r in currentKnown.reports" :key="r.id" class="report" :class="{ important: r.important }">
              <div class="meta"><span>{{ r.sourceName }}</span><span>{{ r.place }}</span><span>发出 第{{ r.tick + 1 }}日 · 送达 第{{ r.arriveTick + 1 }}日</span></div>
              <p>{{ r.text }}</p>
              <small>{{ r.confidenceText }}{{ r.important ? ' · 要报' : '' }}</small>
            </article>

            <div v-if="currentKnown.traces.length" class="block">
              <h2>已知敌踪</h2>
              <p v-for="t in currentKnown.traces" :key="t.id" class="trace">{{ pack.enemyLabel }} · {{ t.text }}</p>
            </div>
            <div v-if="orderRecords.length" class="block">
              <h2>近期军令回执</h2>
              <p v-for="(o, i) in orderRecords" :key="i" class="trace">第{{ o.tick }}日 · {{ taskName[o.task] ?? o.task }} · {{ o.result === 'ok' ? '已受理' : '已作废' }}{{ o.reason ? '（' + o.reason + '）' : '' }}</p>
            </div>
          </template>

          <template v-else>
            <p class="truth-warn">以下包含全知真值（历史军报原文、未送达消息、敌军真实兵力），仅供对局结束后复盘。</p>
            <p v-if="view.score" class="truth-score">终局：{{ view.score.endingTitle }} · {{ view.score.grade }} 级 · {{ Math.round(view.score.total) }} 分</p>
            <div class="block">
              <h2>真实战场态势</h2>
              <article v-for="a in currentTruth.armies" :key="a.id" class="truth-army" :class="{ self: a.faction === currentKnown.playerFaction, gone: a.removed }">
                <b>{{ a.factionName }} · {{ a.name }}</b>
                <span>{{ a.removed ? '已退出战场' : a.place }} · 兵力 {{ a.troops }} · 士气 {{ a.morale }} · 粮 {{ a.foodDays }}日 · {{ a.commander }}</span>
              </article>
            </div>
            <div v-if="(currentFrame.state.intelLeads ?? []).some(l => l.arriveTick <= currentKnown.tick)" class="block">
              <h2>情报档案解密（含隐藏判决）</h2>
              <article v-for="l in (currentFrame.state.intelLeads ?? []).filter(l => l.arriveTick <= currentKnown.tick)" :key="l.id" class="truth-army" :class="{ self: l.verdict === 'confirmed' }">
                <b>{{ l.place }} · {{ l.verdict === 'confirmed' ? '实际属实' : l.verdict === 'false' ? '实际不实' : '难以归类' }}</b>
                <span>{{ l.text }} {{ l.finding ?? '' }}</span>
              </article>
            </div>
            <div class="block">
              <h2>全部军报记录（共 {{ currentTruth.reports.length }} 条）</h2>
              <p v-if="currentTruth.reports.length === 0" class="empty">暂无。</p>
              <article v-for="r in [...currentTruth.reports].reverse()" :key="r.id" class="report">
                <div class="meta"><span>{{ sourceLabel(r.source) }}</span><span>{{ r.place }}</span><span>发出 第{{ r.tick + 1 }}日 · 送达 第{{ r.arriveTick + 1 }}日</span></div>
                <p>{{ r.text }}</p>
                <small>{{ confidenceName[r.confidence] ?? r.confidence }}{{ r.arriveTick > currentKnown.tick ? ' · 尚未送达' : '' }}</small>
              </article>
            </div>
          </template>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.replay-page { height: 100%; display: flex; flex-direction: column; background: var(--paper); overflow: hidden; }
.topbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; border-bottom: 1px solid var(--line); background: #fffdf8; }
.title-group { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.title-group h1 { font-size: 19px; font-family: var(--serif); letter-spacing: .06em; }
.kicker { color: var(--seal); font-size: 11px; letter-spacing: .12em; }
.head-actions, .controls { display: flex; flex-wrap: wrap; gap: 6px; }
.ctl { border: 1px solid var(--line-2); background: #fff; border-radius: 7px; padding: 5px 10px; font-size: 12px; color: var(--ink-2); min-height: 32px; }
.ctl.primary { background: var(--ink); color: #fff; border-color: var(--ink); }
.ctl:disabled { opacity: .4; }
.notice { margin: 8px 16px 0; padding: 8px 12px; background: #f7eadf; border: 1px solid #d9b99d; border-radius: 8px; font-size: 12px; color: #7a2d18; }
.stage { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 410px; }
.map-col { display: flex; flex-direction: column; min-height: 0; }
.map-box { flex: 1; min-height: 0; }
.privacy { margin: 0; padding: 8px 14px; border-top: 1px solid var(--line); font-size: 11.5px; line-height: 1.6; color: var(--ink-3); background: #fffdf8; }
.panel { display: flex; flex-direction: column; min-height: 0; background: #fffdf8; border-left: 1px solid var(--line); padding: 10px 12px; gap: 8px; }
.status-row { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.status-row div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.status-row .right { text-align: right; align-items: flex-end; }
.label { color: var(--ink-3); font-size: 10.5px; }
.status-row b { font-size: 12.5px; }
.timeline { display: flex; flex-direction: column; gap: 3px; }
.timeline input { width: 100%; accent-color: var(--ink); min-height: 28px; }
.muted { color: var(--ink-3); font-size: 11.5px; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); }
.tabs button { flex: 1; background: transparent; border: none; border-bottom: 2px solid transparent; padding: 6px; font-size: 12.5px; color: var(--ink-3); min-height: 32px; }
.tabs button.on { color: var(--ink); border-bottom-color: var(--ink); font-weight: 600; }
.feed { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 2px 24px; }
.report { border-bottom: 1px solid var(--line); padding: 8px 2px 10px; }
.report p { font-size: 13px; line-height: 1.7; margin: 4px 0 3px; color: #2a2c30; }
.report.important p { color: #7d2a1f; }
.meta { display: flex; flex-wrap: wrap; gap: 6px; font-size: 10.5px; color: var(--ink-3); }
.report small { color: var(--ink-3); font-size: 10.5px; }
.block { margin-top: 14px; }
.block h2 { font-size: 12px; color: var(--ink-2); letter-spacing: .08em; margin-bottom: 6px; }
.trace { margin: 3px 0; font-size: 11.5px; color: var(--ink-2); line-height: 1.6; }
.empty { color: var(--ink-3); font-size: 12.5px; padding: 14px 2px; }
.truth-warn { font-size: 11.5px; color: #7a2d18; background: #f9eee6; border: 1px solid #e1c4b4; border-radius: 6px; padding: 7px 9px; line-height: 1.6; margin: 4px 0 8px; }
.truth-score { font-weight: 600; font-size: 12.5px; margin: 4px 0; }
.truth-army { display: flex; flex-direction: column; gap: 2px; padding: 5px 6px; border-left: 3px solid #8a3b3b; margin-bottom: 4px; background: #faf5f0; font-size: 11.5px; }
.truth-army.self { border-left-color: #3f6b46; }
.truth-army.gone { opacity: .55; }
.truth-army span { color: var(--ink-2); }
@media (max-width: 860px) {
  .replay-page { overflow-y: auto; height: auto; min-height: 100%; }
  .stage { grid-template-columns: 1fr; }
  .map-box { height: 42vh; flex: none; }
  .panel { border-left: none; border-top: 1px solid var(--line); }
  .feed { overflow-y: visible; }
  .topbar { padding-left: 10px; padding-right: 10px; }
}
</style>
