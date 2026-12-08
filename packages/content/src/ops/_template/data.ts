// 新战役模板：这是一份**可以直接跑通一局**的最小战役。
//
// 怎么用：
//   1. 复制整个 _template 目录到 packages/content/src/ops/<你的战役 id>/
//   2. 全文替换 TEMPLATE_ID / 占位文案 / 城市部队名
//   3. 在 packs.ts 里 import 并加入 PACKS（顺序 = 站点展示顺序）
//   4. pnpm --filter @aiwar/content test -- template 确认这套骨架没被你改坏
//   5. PACK=<新役> pnpm --filter @aiwar/content test -- fingerprintPack 生成/核对指纹
//
// 这个目录以 _ 开头，不被 content-budget.mjs 计入行数账本，也不进 PACKS。
// 它自己由 test/template.test.ts 钉着——模板一旦不可跑，测试会红。

import type { OpsCampaign, OpsCityDef, OpsRoadDef, OpsArmyDef, DecisionNodeDef } from '@aiwar/sim'
import { difficultyOf } from '../difficulty.js'

/**
 * 地图：先定画布，再摆城。
 *
 * 编译期不检查的几条约定（写错不会报错，只会让地图看起来奇怪或走不动）：
 *   - 所有城坐标必须落在 0..mapWidth / 0..mapHeight 之内；
 *   - 两城之间最好 ≥ 30 像素，否则手机端标签会叠在一起（见 check-mobile）；
 *   - 路网必须连通：有城没有路 = 那支驻军永远出不来；
 *   - 路是「两点之间的行军日数」，不是距离；days 必须为正。
 */
const cities: OpsCityDef[] = [
  { id: 'home', name: '己方都', x: 160, y: 360, owner: 'us', kind: 'capital', terrain: 'plain', garrison: 18000, wall: 2.4, grain: 60 },
  { id: 'march1', name: '行军城', x: 320, y: 360, owner: 'us', kind: 'city', terrain: 'plain', garrison: 6000, wall: 1.4, grain: 24 },
  { id: 'contested', name: '要冲', x: 480, y: 360, owner: 'enemy', kind: 'fort', terrain: 'plain', garrison: 9000, wall: 1.8, grain: 28 },
  { id: 'river', name: '渡口', x: 480, y: 240, owner: 'enemy', kind: 'port', terrain: 'river', garrison: 4000, wall: 1.2, grain: 16 },
  { id: 'march2', name: '南路', x: 320, y: 480, owner: 'us', kind: 'city', terrain: 'mountain', garrison: 5000, wall: 1.3, grain: 20 },
  { id: 'enemyHome', name: '敌方都', x: 660, y: 360, owner: 'enemy', kind: 'capital', terrain: 'plain', garrison: 16000, wall: 2.2, grain: 55 },
  { id: 'enemyPort', name: '敌港', x: 660, y: 220, owner: 'enemy', kind: 'port', terrain: 'river', garrison: 3000, wall: 1.1, grain: 12 },
  { id: 'rear', name: '后方', x: 160, y: 480, owner: 'us', kind: 'city', terrain: 'plain', garrison: 4000, wall: 1.2, grain: 18 },
]

/** 路网：必须把上面所有城连成一棵树（或多几条边），不能有孤岛 */
const roads: OpsRoadDef[] = [
  { id: 'r1', from: 'home', to: 'march1', days: 2, kind: 'road' },
  { id: 'r2', from: 'march1', to: 'contested', days: 2, kind: 'road' },
  { id: 'r3', from: 'contested', to: 'enemyHome', days: 3, kind: 'road' },
  { id: 'r4', from: 'contested', to: 'river', days: 1, kind: 'road' },
  { id: 'r5', from: 'river', to: 'enemyPort', days: 2, kind: 'river', name: '大河' },
  { id: 'r6', from: 'enemyPort', to: 'enemyHome', days: 2, kind: 'river', name: '大河' },
  { id: 'r7', from: 'home', to: 'march2', days: 2, kind: 'road' },
  { id: 'r8', from: 'march2', to: 'contested', days: 3, kind: 'mountain' },
  { id: 'r9', from: 'home', to: 'rear', days: 1, kind: 'road' },
  { id: 'r10', from: 'rear', to: 'march2', days: 2, kind: 'road' },
]

/**
 * 部队：faction 必须出现在 factions 里，city 必须是上面的城 id。
 * 下面两支部队各带 5 万人左右，是为了让模板一开局就有「能打」的盘面。
 */
const armies: OpsArmyDef[] = [
  { id: 'us-main', name: '我方主力', faction: 'us', commander: '主帅', troops: 30000, type: 'infantry', morale: 80, fatigue: 5, training: 1.1, foodDays: 24, city: 'march1' },
  { id: 'us-side', name: '我方偏师', faction: 'us', commander: '偏将', troops: 12000, type: 'cavalry', morale: 74, fatigue: 10, training: 1.0, foodDays: 20, city: 'march2' },
  { id: 'enemy-main', name: '敌方主力', faction: 'enemy', commander: '敌帅', troops: 26000, type: 'infantry', morale: 78, fatigue: 8, training: 1.0, foodDays: 22, city: 'contested' },
  { id: 'enemy-reserve', name: '敌方预备', faction: 'enemy', commander: '敌副', troops: 14000, type: 'mixed', morale: 70, fatigue: 6, training: 0.95, foodDays: 20, city: 'enemyHome' },
]

/**
 * 决策节点：站点按 id 顺序触发，选项 id 用 opt1..optN，defaultOption 必须在 options 里。
 *
 * 三条硬约定（test/invariants.test.ts 会逐条核对）：
 *   - 每个节点都要真的会在某一局触发（触发条件不能永远为假）；
 *   - 每个选项都要在盘面上留下可观测改动（旗标/vars/部队/城邑/军令任一）；
 *   - 节点数落在 7–12 之间（太少没权衡，太多打断节奏）。
 */
const decisions: DecisionNodeDef[] = [
  {
    id: 'd1', title: '出击还是固守',
    prompt: '敌人占据要冲，是先发制人还是等其来攻？',
    options: [
      { id: 'opt1', label: '即刻出击', desc: '抢在敌军集结前压上去。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '固守待变', desc: '依托城池消耗敌军粮道。', hint: '稳但慢。' },
      { id: 'opt3', label: '分兵试探', desc: '只派偏师接触，主力不动。', hint: '折中。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd2', title: '主攻方向',
    prompt: '要冲正面墙高，渡口侧翼薄弱。打哪一处？',
    options: [
      { id: 'opt1', label: '强攻要冲', desc: '正面压上去。', hint: '堂堂之阵。' },
      { id: 'opt2', label: '绕攻渡口', desc: '夺渡口，断其侧翼。', hint: '需要行军。', recommended: true },
      { id: 'opt3', label: '两路并进', desc: '兵力分散但形成夹击。', hint: '兵力不足时风险大。' },
    ],
    defaultOption: 'opt2',
  },
  {
    id: 'd3', title: '粮道之争',
    prompt: '敌军粮秣经渡口转运，是否分兵袭扰？',
    options: [
      { id: 'opt1', label: '派偏师袭粮', desc: '削弱敌军持久力。', hint: '分兵。', recommended: true },
      { id: 'opt2', label: '集中兵力决战', desc: '不管粮道，求速胜。', hint: '高风险。' },
      { id: 'opt3', label: '就地筹粮', desc: '先解决自身补给。', hint: '保守。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd4', title: '敌军求援',
    prompt: '敌方向其都城请援，援军约三日可至。',
    options: [
      { id: 'opt1', label: '围点打援', desc: '先围而不攻，等援军离开坚城。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '抢在援军前破城', desc: '全力攻城。', hint: '时间紧。' },
      { id: 'opt3', label: '撤退整军', desc: '放弃攻势，保住主力。', hint: '保守。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd5', title: '士气与休整',
    prompt: '连战之后部队疲劳，是否暂停攻势休整？',
    options: [
      { id: 'opt1', label: '休整一日', desc: '恢复士气与体力。', hint: '放慢节奏。', recommended: true },
      { id: 'opt2', label: '不休整，继续压', desc: '抢时间，但疲劳累积。', hint: '激进。' },
      { id: 'opt3', label: '轮换部队', desc: '一部分休整一部分接战。', hint: '复杂但均衡。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd6', title: '敌军溃退',
    prompt: '敌军阵线松动，是追击还是收兵？',
    options: [
      { id: 'opt1', label: '全力追击', desc: '扩大战果。', hint: '历史选择。', recommended: true },
      { id: 'opt2', label: '稳固阵地', desc: '先占要点，再图后举。', hint: '稳。' },
      { id: 'opt3', label: '收兵整补', desc: '保存实力。', hint: '保守。' },
    ],
    defaultOption: 'opt1',
  },
  {
    id: 'd7', title: '战后处置',
    prompt: '战役将定，如何处置降卒与所占之地？',
    options: [
      { id: 'opt1', label: '安抚降众', desc: '收人心，但耗粮。', hint: '长远。', recommended: true },
      { id: 'opt2', label: '遣散归乡', desc: '省粮，但无所得。', hint: '省。' },
      { id: 'opt3', label: '严惩首恶', desc: '震慑，但失人心。', hint: '强硬。' },
    ],
    defaultOption: 'opt1',
  },
]

// 难度：只写 label 与本役不同的数值；其余四档默认值由 difficulty.ts 提供
const difficulty = difficultyOf({
  hist: '情报较准，敌军按史实路线行动',
  normal: '情报有噪声，敌军会试探',
  hard: '假报增多，敌军会调整主攻',
  hell: '情报含混，敌军不惜代价',
})

export const templateCampaign: OpsCampaign = {
  meta: {
    id: 'TEMPLATE_ID',
    title: '模板战役',
    subtitle: '某年某月 · 占位',
    era: '占位时代',
    premise: '一句话说清这场战役的赌注。',
    dateLabel: '某年 · 某月',
    startLabel: '第一日',
    playerRole: '指挥层（职务视角，不具名）',
    background: '两三句交代战前态势：谁打谁、为什么打、盘子多大。',
    objective: '这一局的胜利条件是什么；失败条件是什么。',
    infoTip: '玩家只能看到战报与势力范围，看不到精确兵力；情报有延迟、有误差、可能出错。',
    dossier: [
      { title: '战前态势', text: '史实上开局时的局面。' },
      { title: '兵力与数字', text: '双方大致兵力，以及数字的分歧说明。' },
      { title: '数字与分歧', text: '哪些数字有异说，游戏内如何写意处理。' },
    ],
    disclaimer: '本作以公开史料为背景进行写意改编：地图、兵力、时间线均经游戏化处理，不代表严格战史。',
  },
  playerFaction: 'us',
  enemyFactions: ['enemy'],
  factions: {
    us: { name: '我方', color: '#2f6f8f', short: '我' },
    enemy: { name: '敌方', color: '#8a3b3b', short: '敌' },
  },
  mapWidth: 800,
  mapHeight: 640,
  cities,
  roads,
  armies,
  decisions,
  difficulty,
  balance: {
    battleIntensity: 1,
    ambushMultiplier: 1.8,
    routTroopRatio: 0.55,
    routMorale: 25,
    supplyFactor: 1,
    maxFoodDays: 24,
    resupplyDays: 3,
    siegeGarrisonLoss: 0.02,
    siegeGrainLoss: 1,
    desertionPerDay: 0.01,
  },
  weather: [
    { id: 'clear', label: '晴' },
    { id: 'wind', label: '风' },
    { id: 'rain', label: '雨' },
  ],
  rulesId: 'TEMPLATE_ID',
}
