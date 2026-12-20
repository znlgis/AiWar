<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Task, OrderDraft } from '@aiwar/sim'
import { store, submitOrder, orderPreview, closeOrder, currentPack } from '../../store/game'
import { trapTab } from '../../composables/modalFocus'

const ui = computed(() => store.ui!)
const armies = computed(() => ui.value.armies)
const cities = computed(() => ui.value.cities.filter(c => c.known || c.owner === ui.value.playerFaction))
const selectedArmies = ref<string[]>([])
const task = ref<Task>('march')
const target = ref('')
const error = ref('')
const sheet = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null
function onKeydown(evt: KeyboardEvent): void {
  if (evt.key === 'Escape') { evt.preventDefault(); cancel(); return }
  trapTab(evt, sheet.value)
}
onMounted(async () => {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.addEventListener('keydown', onKeydown)
  await nextTick()
  ;(sheet.value?.querySelector<HTMLElement>('.chip:not([disabled])') ?? sheet.value)?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (!store.orderOpen && returnFocus?.isConnected) returnFocus.focus()
})
function applyPreset(): void {
  const preset = store.orderPreset
  if (!preset) return
  task.value = preset.task
  target.value = preset.target
}
applyPreset()
watch(() => store.orderPreset, () => { applyPreset(); error.value = '' })

// 军令只有一种形态：部队 → 任务 → 目标。
// 旧引擎的「修饰（疾行/隐蔽/示弱/夜行/弃辎重）」与「外交遣使」随 legacy 一起下线：
// 十战的战役规则各自用 vars/flags 把代价写进决策与每日结算，不再由 UI 拼修饰词。
const TASKS = computed(() => currentPack().tasks as { id: Task; label: string }[])
const needsTarget = computed(() => ['march', 'hold', 'feint', 'assault', 'ambush', 'strike', 'retreat', 'forage', 'scout', 'cross'].includes(task.value))
const draft = computed<OrderDraft>(() => ({
  task: task.value,
  armyIds: selectedArmies.value,
  target: target.value || undefined,
}))
const preview = computed(() => orderPreview(draft.value))
const tokenText = computed(() => task.value === 'hold' ? '驻守不耗军令牌' : '消耗 1 枚军令牌')

function toggleArmy(id: string) {
  const i = selectedArmies.value.indexOf(id)
  if (i >= 0) selectedArmies.value.splice(i, 1)
  else if (selectedArmies.value.length < 3) selectedArmies.value.push(id)
}
function pickTarget(id: string) { target.value = id }
function submit() {
  error.value = ''
  if (selectedArmies.value.length === 0) { error.value = '先选择受令部队'; return }
  if (needsTarget.value && !target.value && task.value !== 'hold') { error.value = '先选择目标城邑'; return }
  const msg = submitOrder({ ...draft.value, armyIds: selectedArmies.value })
  if (msg) { error.value = msg; return }
  closeOrder()
  selectedArmies.value = []
  target.value = ''
}
function cancel() { closeOrder() }
</script>

<template>
  <div class="overlay" @click.self="cancel">
    <div ref="sheet" class="sheet" role="dialog" aria-modal="true" aria-labelledby="order-title" tabindex="-1">
      <header>
        <h2 id="order-title">军令</h2>
        <p class="muted small">{{ tokenText }} · 有 1–2 日传令延迟，令到方行</p>
      </header>

      <section>
        <h3>一、受令部队</h3>
        <div class="chips">
          <button v-for="a in armies" :key="a.id" class="chip" :class="{ on: selectedArmies.includes(a.id) }" @click="toggleArmy(a.id)">
            {{ a.name }}<span class="muted">{{ a.task }}</span>
          </button>
        </div>
      </section>

      <section>
        <h3>二、任务</h3>
        <div class="chips">
          <button v-for="t in TASKS" :key="t.id" class="chip" :class="{ on: task === t.id }" @click="task = t.id; target = ''">{{ t.label }}</button>
        </div>
      </section>

      <section v-if="needsTarget">
        <h3>三、目标</h3>
        <div class="chips cities">
          <button v-for="c in cities" :key="c.id" class="chip" :class="{ on: target === c.id }" @click="pickTarget(c.id)">{{ c.name }}</button>
        </div>
      </section>

      <div class="preview">
        <span class="muted small">军令预览</span>
        <p>{{ preview || '尚未选择' }}</p>
      </div>

      <p v-if="error" class="error">{{ error }}</p>

      <footer>
        <button class="btn ghost" @click="cancel">取消</button>
        <button class="btn primary" @click="submit">发令</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(24, 24, 22, 0.4); z-index: 50; display: flex; align-items: flex-end; justify-content: center; }
.sheet { width: min(720px, 100%); max-height: 92vh; overflow-y: auto; background: #fffdf8; border-radius: 14px 14px 0 0; padding: 20px 22px calc(26px + env(safe-area-inset-bottom)); box-shadow: 0 -10px 40px rgba(0,0,0,.2); }
header h2 { font-size: 19px; font-family: var(--serif); letter-spacing: .08em; }
section { margin-top: 14px; }
h3 { font-size: 12px; color: var(--ink-3); font-weight: 500; margin-bottom: 7px; letter-spacing: .08em; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 1px solid var(--line-2); background: #fff; color: var(--ink-2); border-radius: 16px; padding: 5px 12px; font-size: 12.5px; }
.chip span { margin-left: 5px; font-size: 11px; color: var(--ink-3); }
.chip.on { background: var(--ink); border-color: var(--ink); color: #fff; }
.chip.on span { color: #cfcfcf; }
.preview { margin-top: 16px; border: 1px dashed var(--line-2); border-radius: 8px; padding: 10px 12px; background: var(--paper); }
.preview p { margin: 4px 0 0; font-size: 14px; color: var(--ink); }
.error { color: var(--seal); font-size: 12.5px; margin-top: 10px; }
footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
@media (min-width: 760px) { .overlay { align-items: center; } .sheet { border-radius: 14px; } }
</style>
