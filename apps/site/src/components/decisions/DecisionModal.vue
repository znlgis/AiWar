<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { store, choose, currentPack } from '../../store/game'
import { trapTab } from '../../composables/modalFocus'

const ui = computed(() => store.ui!)
const selected = ref<string>('')
// 默认折叠证据，先让标题、问题与选项占据首屏；玩家可随时点“此刻所知”展开。
const sheet = ref<HTMLElement | null>(null)
// 节点会换、组件不会卸载：不清空选择的话，新节点会带着上一节点的选择，
// 而各战役的选项 id 都是 opt1..opt4，确认键直接可点，等于替玩家选了。
const showEvidence = ref(false)
watch(() => ui.value.pendingNode, () => { selected.value = ''; showEvidence.value = false })
const pct = computed(() => {
  const total = currentPack().difficulty[store.difficulty].decisionSeconds
  return Math.max(0, Math.min(100, (ui.value.decisionSeconds / total) * 100))
})
function confirm() {
  if (!selected.value) return
  choose(selected.value)
}

// 无障碍：遮罩能挡鼠标但挡不住 Tab，打开时把焦点收进面板，
// Esc 把焦点拉回第一个选项（决策不可关闭，只能定策或等逾时）。
function focusFirstOption(): void {
  const first = sheet.value?.querySelector<HTMLElement>('.option')
  ;(first ?? sheet.value)?.focus()
}
function onKeydown(evt: KeyboardEvent): void {
  if (!ui.value.pendingNode) return
  if (evt.key === 'Escape') { evt.preventDefault(); focusFirstOption(); return }
  trapTab(evt, sheet.value)
}
watch(() => ui.value.pendingNode, async (id) => {
  if (!id) return
  await nextTick()
  focusFirstOption()
})
onMounted(() => { document.addEventListener('keydown', onKeydown) })
onBeforeUnmount(() => { document.removeEventListener('keydown', onKeydown) })
</script>

<template>
  <div v-if="ui.pendingNode" class="overlay">
    <div
      ref="sheet"
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="decision-title"
      tabindex="-1"
    >
      <header class="head">
        <span class="kicker">关键决策</span>
        <h2 id="decision-title">{{ ui.nodeTitle }}</h2>
        <div class="timer"><span :style="{ width: pct + '%' }" /></div>
      </header>
      <p class="prompt">{{ ui.nodePrompt }}</p>
      <section v-if="ui.evidence" class="evidence" aria-label="定策此刻已知的证据">
        <button type="button" class="evidence-toggle" :aria-expanded="showEvidence" @click="showEvidence = !showEvidence">
          <span>此刻所知</span>
          <small>{{ ui.evidence.reports.length }} 条已送达军报 · {{ ui.evidence.traces.length }} 条已知敌踪</small>
          <em>{{ showEvidence ? '收起' : '展开' }}</em>
        </button>
        <div v-if="showEvidence" class="evidence-body">
          <p class="evidence-note">只含此刻已经送达的军报与当时的认知，不含事后真值。可信度是消息的可靠程度，不是事实保证。</p>
          <div v-if="ui.evidence.reports.length" class="evidence-list">
            <article v-for="r in [...ui.evidence.reports].reverse()" :key="r.id" class="evidence-report" :class="{ important: r.important }">
              <div class="evidence-meta">
                <span>{{ r.place }}</span><span>发出 第{{ r.tick + 1 }}日 · 送达 第{{ r.arriveTick + 1 }}日</span><span>{{ r.confidence === 'high' ? '可信度高' : r.confidence === 'mid' ? '可信度中' : '可信度低' }}</span>
              </div>
              <p>{{ r.text }}</p>
            </article>
          </div>
          <p v-else class="evidence-empty">此刻还没有送达的军报，只能依据眼前局势判断。</p>
          <div v-if="ui.evidence.traces.length" class="evidence-traces">
            <b>已知敌踪（最后出现位置）</b>
            <p v-for="t in ui.evidence.traces" :key="t.armyId + '-' + t.seenTick">
              最后出现：{{ t.place }} · {{ t.band }} · 第{{ t.seenTick + 1 }}日（{{ t.confidence === 'high' ? '可信度高' : t.confidence === 'mid' ? '可信度中' : '可信度低' }}）
            </p>
          </div>
          <div v-if="ui.evidence.armies.length" class="evidence-armies">
            <b>我军当时态势</b>
            <p v-for="a in ui.evidence.armies" :key="a.id">{{ a.name }} · {{ a.place }} · {{ a.task }} · 气{{ a.morale }} · 粮{{ a.food }} · 道{{ a.supply }}</p>
          </div>
          <div v-if="(ui.evidence.intel ?? []).length" class="evidence-traces">
            <b>当时在案的研判线索</b>
            <p v-for="l in ui.evidence.intel ?? []" :key="l.id">{{ l.place }} · {{ l.status === 'unverified' ? '待核' : l.status === 'confirmed' ? '已核实' : l.status === 'refuted' ? '已查明不实' : l.status === 'inconclusive' ? '核验难定' : '已过时' }} · {{ l.finding ?? l.text }}</p>
          </div>
        </div>
      </section>
      <div class="options">
        <button
          v-for="(opt, i) in ui.options"
          :key="opt.id"
          class="option"
          :class="{ selected: selected === opt.id, recommended: opt.recommended }"
          :aria-pressed="selected === opt.id"
          @click="selected = opt.id"
        >
          <span class="index">{{ String.fromCharCode(65 + i) }}</span>
          <span class="body">
            <span class="label">{{ opt.label }}</span>
            <span class="desc">{{ opt.desc }}</span>
            <span v-if="opt.hint" class="hint">{{ opt.hint }}</span>
          </span>
        </button>
      </div>
      <footer class="foot">
        <span class="count" role="timer" aria-live="polite">还剩 {{ ui.decisionSeconds }} 秒，逾时依令而行并折损一枚军令牌</span>
        <button class="btn primary" :disabled="!selected" @click="confirm">确认此策</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(24, 24, 22, 0.42); display: flex; align-items: center; justify-content: center; padding: 18px; z-index: 40; }
.sheet { width: min(760px, 100%); max-height: 92vh; overflow-y: auto; background: #fffdf8; border-radius: 14px; padding: 22px 24px; box-shadow: 0 18px 50px rgba(0, 0, 0, 0.25); }
.head { display: flex; flex-direction: column; gap: 4px; }
.kicker { font-size: 11px; letter-spacing: 0.2em; color: var(--seal); }
.head h2 { font-size: 22px; font-family: var(--serif); letter-spacing: 0.06em; }
.timer { height: 3px; background: var(--line); border-radius: 2px; margin-top: 8px; overflow: hidden; }
.timer span { display: block; height: 100%; background: var(--seal); transition: width 1s linear; }
.prompt { font-size: 14px; color: var(--ink-2); line-height: 1.8; margin: 14px 0 16px; }
.evidence { border: 1px solid var(--line); border-radius: 9px; margin: 0 0 14px; background: var(--paper-2); overflow: hidden; }
.evidence-toggle { width: 100%; min-height: 38px; background: transparent; border: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 7px 11px; text-align: left; color: var(--ink-2); }
.evidence-toggle span { font-size: 12.5px; font-weight: 600; }
.evidence-toggle small { font-size: 11px; color: var(--ink-3); flex: 1; }
.evidence-toggle em { font-style: normal; font-size: 11px; color: var(--ink-3); }
.evidence-body { padding: 0 11px 10px; border-top: 1px solid var(--line); }
.evidence-note { font-size: 11px; color: var(--ink-3); line-height: 1.6; margin: 7px 0; }
.evidence-list { max-height: 150px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
.evidence-report { border-left: 2px solid var(--line-2); padding-left: 8px; }
.evidence-report.important { border-left-color: var(--seal); }
.evidence-report p { font-size: 12px; line-height: 1.65; color: var(--ink-2); margin: 1px 0 0; }
.evidence-meta { display: flex; flex-wrap: wrap; gap: 7px; font-size: 10.5px; color: var(--ink-3); }
.evidence-empty { font-size: 12px; color: var(--ink-3); margin: 6px 0; }
.evidence-traces, .evidence-armies { margin-top: 8px; font-size: 11.5px; line-height: 1.7; color: var(--ink-2); }
.evidence-traces p, .evidence-armies p { margin: 1px 0; }
.options { display: flex; flex-direction: column; gap: 10px; }
.option { display: flex; gap: 14px; text-align: left; padding: 14px 16px; border: 1px solid var(--line-2); border-radius: 10px; background: #fff; transition: border-color 0.15s, background 0.15s; }
.option:hover { border-color: var(--ink-3); }
.option.selected { border-color: var(--ink); background: var(--paper-2); }
.index { width: 26px; height: 26px; flex: none; border-radius: 50%; border: 1px solid var(--line-2); display: flex; align-items: center; justify-content: center; font-size: 13px; color: var(--ink-2); }
.option.selected .index { background: var(--ink); color: #fff; border-color: var(--ink); }
.body { display: flex; flex-direction: column; gap: 3px; }
.label { font-size: 15px; font-weight: 600; color: var(--ink); }
.label em { font-style: normal; font-size: 10px; color: var(--seal); border: 1px solid var(--seal); border-radius: 3px; padding: 0 4px; margin-left: 8px; vertical-align: 2px; }
.desc { font-size: 12.5px; color: var(--ink-2); }
.hint { font-size: 12px; color: var(--ink-3); }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; }
.count { font-size: 12px; color: var(--ink-3); }
@media (max-width: 600px) { .sheet { padding: 18px; } .foot { flex-direction: column; align-items: stretch; } }
</style>
