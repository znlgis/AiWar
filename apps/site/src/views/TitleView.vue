<script setup lang="ts">
import { computed } from 'vue'
import { store, PACKS, currentPack, startGame, toBriefing, toAbout, checkSave, hasSaveFor, openReplayImport } from '../store/game'
import type { DifficultyId } from '@aiwar/sim'
import heroArt from '../assets/art/title-hero.jpg'

const diffs: { id: DifficultyId; name: string; label: string }[] = [
  { id: 'hist', name: '史实', label: '情报较准 · 决策窗口宽' },
  { id: 'normal', name: '普通', label: '有噪声 · 敌方会用计' },
  { id: 'hard', name: '困难', label: '假报多 · 会被识破' },
  { id: 'hell', name: '地狱', label: '情报含混 · 多重反制' },
]
const selected = computed(() => currentPack())
const selectedSave = computed(() => hasSaveFor(store.packId))
const selectedInvalid = computed(() => store.invalidPacks.includes(store.packId))
function pick(id: string) {
  store.packId = id
  store.saveError = ''
  checkSave()
}
function begin() {
  checkSave()
  if (store.invalidPacks.includes(store.packId)) {
    const proceed = window.confirm('这份存档无法读取，已原样保留。开始新战役会在首次保存时覆盖它，是否继续？')
    if (!proceed) return
  }
  store.saveError = ''
  toBriefing()
}
function cont() {
  startGame(true, store.packId)
}
</script>

<template>
  <main class="page title-page">
    <!-- 标题页主视觉：写意古地图铺在最底层，向下淡出；纯装饰，读屏跳过 -->
    <div class="hero-art" aria-hidden="true" :style="{ backgroundImage: 'url(' + heroArt + ')' }" />
    <div class="wrap">
      <header class="hero">
        <span class="eyebrow">AI 战争模拟器</span>
        <h1 class="serif">AI 战争模拟器</h1>
        <p class="sub">{{ PACKS.map(p => p.meta.title).join(' · ') }}</p>
        <p class="lede">只凭前线战报与势力范围，在关键节点做出决策。战场由推演内核与敌方 AI 决定——结局不必与史书相同。</p>
      </header>

      <section class="campaigns">
        <button
          v-for="pack in PACKS"
          :key="pack.id"
          class="campaign card"
          :class="{ on: store.packId === pack.id }"
          @click="pick(pack.id)"
        >
          <span class="era">{{ pack.meta.era }}</span>
          <span class="title serif">{{ pack.meta.title }}</span>
          <span class="sub">{{ pack.meta.subtitle }}</span>
          <span class="blurb">{{ pack.meta.blurb }}</span>
          <span v-if="hasSaveFor(pack.id)" class="saved" :class="{ bad: store.invalidPacks.includes(pack.id) }">{{ store.invalidPacks.includes(pack.id) ? '存档异常' : '有存档' }}</span>
        </button>
      </section>

      <section class="diff-card card">
        <div class="diff-head">
          <h2>难度</h2>
          <span class="muted">当前：{{ selected.meta.title }}</span>
        </div>
        <div class="diff-grid">
          <button v-for="d in diffs" :key="d.id" class="diff" :class="{ on: store.difficulty === d.id }" :aria-pressed="store.difficulty === d.id" @click="store.difficulty = d.id">
            <span class="name">{{ d.name }}</span>
            <span class="label">{{ d.label }}</span>
          </button>
        </div>
        <p class="note">难度影响情报质量、决策窗口与关键事件（风向、敌军是否自乱）的走势，不给敌方兵力数值加成。</p>
      </section>

      <div class="actions">
        <button class="btn primary big" @click="begin">开始战役</button>
        <button v-if="selectedSave" class="btn big" @click="cont">继续本战役</button>
        <button class="btn ghost big" @click="toAbout">玩法与史料</button>
        <button class="btn ghost big" @click="openReplayImport">载入回放码</button>
      </div>
      <p v-if="store.saveError" class="save-error" role="alert">{{ store.saveError }}</p>
      <p v-else-if="selectedInvalid && selectedSave" class="save-warning">这份存档无法用当前版本读取；原档已保留，可继续尝试读取，或确认后另开新局。</p>

      <footer class="foot">
        <span>历史写意改编 · 地图与兵力经游戏化处理</span>
        <span class="muted">单局约 5–8 分钟</span>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.title-page { position: relative; background: radial-gradient(1200px 600px at 50% -10%, #fffdf8 0%, var(--paper) 60%); overflow-y: auto; }
/* 底图当「纸纹抬头」用，不当背景画看：只露顶部一条，靠纸色蒙版压到近乎纹理。
   第一版直接把整张图铺在半屏上（opacity .5），结果是地图线条穿过标题与导语，
   读起来比没有图更乱 —— 装饰层必须明显弱于信息层。 */
.hero-art {
  position: absolute; inset: 0 0 auto; height: min(46vh, 440px); pointer-events: none;
  background-position: 50% 26%; background-size: cover; background-repeat: no-repeat;
  opacity: 0.42;
}
/* 纸色蒙版：顶部留一点点图，越往下越接近纯纸，到导语时已经彻底盖住 */
.hero-art::after {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(245, 244, 239, 0.42) 0%, rgba(245, 244, 239, 0.8) 46%, var(--paper) 92%);
}
.wrap { position: relative; }
.wrap { width: min(980px, 100%); margin: 0 auto; padding: 40px 24px 32px; display: flex; flex-direction: column; gap: 22px; }
.hero { text-align: center; }
.eyebrow { font-size: 12px; letter-spacing: 0.32em; color: var(--seal); }
.hero h1 { font-size: clamp(38px, 7vw, 64px); letter-spacing: 0.18em; margin: 8px 0 6px; }
.sub { color: var(--ink-2); font-size: 13.5px; letter-spacing: 0.06em; }
.lede { max-width: 600px; margin: 14px auto 0; color: var(--ink-2); font-size: 14px; line-height: 1.9; }
.campaigns { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 8px; }
.campaign { text-align: left; display: flex; flex-direction: column; gap: 4px; padding: 12px; border: 1px solid var(--line); background: #fff; border-radius: 10px; position: relative; }
.campaign.on { border-color: var(--ink); background: var(--paper-2); }
.campaign .era { font-size: 11px; color: var(--seal); letter-spacing: 0.1em; }
.campaign .title { font-size: 18px; letter-spacing: 0.08em; }
.campaign .sub { font-size: 10.5px; color: var(--ink-3); }
.campaign .blurb { font-size: 11px; color: var(--ink-2); line-height: 1.6; margin-top: 4px; }
.campaign .saved { position: absolute; right: 8px; top: 8px; font-size: 10px; color: #3f6b46; border: 1px solid #9db8a2; border-radius: 3px; padding: 0 4px; }
.campaign .saved.bad { color: #7d2a1f; border-color: #d8b8b0; }
.save-error, .save-warning { margin: -8px 0 0; text-align: center; font-size: 12px; line-height: 1.7; }
.save-error { color: #7d2a1f; }
.save-warning { color: var(--ink-2); }
.diff-card h2 { font-size: 14px; color: var(--ink-2); letter-spacing: 0.08em; }
.diff-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
.diff-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.diff { text-align: left; border: 1px solid var(--line); background: #fff; border-radius: 9px; padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
.diff.on { border-color: var(--ink); background: var(--paper-2); }
.diff .name { font-size: 15px; font-weight: 600; }
.diff .label { font-size: 11.5px; color: var(--ink-3); }
.note { margin: 10px 0 0; font-size: 12px; color: var(--ink-3); }
.actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
.btn.big { padding: 12px 30px; font-size: 15px; }
.foot { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--ink-3); border-top: 1px solid var(--line); padding-top: 14px; }
@media (max-width: 900px) { .campaigns { grid-template-columns: repeat(2, 1fr); } .diff-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 560px) { .campaigns { grid-template-columns: 1fr; } .wrap { padding-top: 26px; } }
</style>
