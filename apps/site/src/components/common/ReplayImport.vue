<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { closeReplayImport, loadReplayCode, store } from '../../store/game'
import { trapTab } from '../../composables/modalFocus'

const code = ref('')
const error = ref('')
const pasteArea = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

function onPaste(evt: ClipboardEvent): void {
  evt.preventDefault()
  const text = evt.clipboardData?.getData('text/plain') ?? ''
  if (text.trim()) { code.value = text; error.value = '' }
  else error.value = '剪贴板里没有文字'
}
async function readClipboard(): Promise<void> {
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) { error.value = '剪贴板里没有文字'; return }
    code.value = text
    error.value = ''
  } catch { error.value = '浏览器未允许读取剪贴板，请点“在此粘贴”后按 Ctrl+V（手机长按粘贴）' }
}
function submit(): void {
  error.value = ''
  const result = loadReplayCode(code.value)
  if (result) error.value = result
}
function onKeydown(evt: KeyboardEvent): void {
  if (!store.replayImportOpen) return
  if (evt.key === 'Escape') { evt.preventDefault(); closeReplayImport(); return }
  trapTab(evt, dialog.value)
}
watch(() => store.replayImportOpen, async (open) => {
  if (open) {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    pasteArea.value?.focus()
  } else {
    const back = returnFocus
    returnFocus = null
    if (back?.isConnected) back.focus()
  }
})
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div v-if="store.replayImportOpen" class="overlay" @click.self="closeReplayImport">
    <section ref="dialog" class="dialog" role="dialog" aria-modal="true" aria-labelledby="replay-import-title">
      <h2 id="replay-import-title">载入战史回放</h2>
      <p class="hint">回放码只含战役、难度、种子与操作记录，不含对局真值。载入后从开局重演；不会改动已有存档或正在进行的对局。</p>
      <button ref="pasteArea" type="button" class="paste-zone" @paste="onPaste" @click="readClipboard">
        <b>{{ code ? '已读取回放码' : '在此粘贴回放码' }}</b>
        <span>点击可读取剪贴板，也可以按 Ctrl+V（手机长按粘贴）</span>
      </button>
      <p v-if="code" class="read-state">已读取 {{ code.length }} 个字符</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="btn ghost" @click="closeReplayImport">取消</button>
        <button type="button" class="btn primary" :disabled="!code.trim()" @click="submit">重演此局</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(24,24,22,.42); display: flex; align-items: center; justify-content: center; padding: 18px; z-index: 60; }
.dialog { width: min(520px, 100%); background: #fffdf8; border-radius: 14px; padding: 22px 24px; box-shadow: 0 18px 50px rgba(0,0,0,.25); display: flex; flex-direction: column; gap: 10px; }
h2 { font-family: var(--serif); font-size: 20px; letter-spacing: .08em; }
.hint { font-size: 12.5px; line-height: 1.8; color: var(--ink-2); margin: 0; }
.paste-zone { width: 100%; min-height: 104px; border: 1px dashed var(--ink-3); border-radius: 10px; background: var(--paper-2); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; padding: 12px; color: var(--ink-2); }
.paste-zone b { font-size: 14px; }
.paste-zone span { font-size: 11.5px; color: var(--ink-3); }
.read-state { font-size: 11.5px; color: #3f6b46; margin: 0; }
.error { font-size: 12px; line-height: 1.6; color: #7a2d18; background: #f9eee6; border-radius: 6px; padding: 7px 9px; margin: 0; }
footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
footer button { min-height: 36px; }
</style>
