// 本役语料：同一个事件，用本役的口吻说。
//
// 引擎会自己发出 16 个通用 key（battle.* / siege.* / supply.* / intel.* / politics.*），
// narrator.ts 的 BASE 已经给了跨时代可用的兜底句。这里只写「本役专属」的两类：
//   1. 覆写通用 key，让通用事件带上本役的说法；
//   2. 自定义 key（本模板用 template.*），只在 rules.ts 里主动调用。
//
// 约定：不许出现别时代的军语。208 年的江上不会有「电台」，1948 年的战场不该说「鸣金」。
// properties.test.ts 的「古代战役语料不含近代军语」会按战役年代核对这件事。

type Corpus = Record<string, string[]>

export const TEMPLATE_CORPUS: Corpus = {
  // ---- 覆写通用 key：把话说到本役的场景里 ----
  'opening.situation': [
    '两军在要冲对峙，斥候往来不绝。',
    '前军已抵要冲城下，敌军闭门不出，旌旗相望。',
  ],
  'battle.start': [
    '{place}方向接战，尘头大起。',
    '我军与敌于{place}接战，两翼正在展开。',
  ],
  'battle.rout': [
    '{place}一战，{loser}阵脚松动，向后溃退。',
    '{loser}退出{place}，{winner}占据战场。',
  ],
  'battle.annihilated': [
    '{place}被围之敌溃散，不复成军。',
  ],
  'siege.fall': [
    '{city}城门被破，我军入城。',
  ],
  'supply.low': [
    '{army}转运不继，军中开始节粮。',
  ],

  // ---- 本役自定义 key：只有 rules.ts 会发 ----
  'template.opening_plan': [
    '幕府定策：先取要冲，再图其都。',
    '军议已定，主力向要冲开进。',
  ],
  'template.flank': [
    '偏师自南路绕出，敌军侧翼暴露。',
    '南路偏师已至，敌军不得不分兵。',
  ],
  'template.raid': [
    '我轻骑袭其粮道，焚其辎重数十车。',
    '敌军转运队遇袭，粮秣折损。',
  ],
  'template.enemy_relief': [
    '斥候报：敌方援军已自都城开拔，约三日可至。',
    '敌方发援，旗号自都城方向而来。',
  ],
  'template.pursue': [
    '敌阵已乱，我军纵兵追击，俘获甚众。',
    '敌军向都城方向退去，我军紧随其后。',
  ],
}
