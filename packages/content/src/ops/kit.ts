// 十役 rules.ts 的共用机件。
//
// 这些函数在十份 rules.ts 里各抄了一遍（army/dist/moveToward/orderTo/holdAll/
// moraleOf/fatigueOf/bump/fill/sayLine/dedupe/end…），语义还不完全一致：
// 有的 moveToward 先判 removed、有的不判；有的 holdAt 把 arrived 置 true、
// 有的走 setOrder 置 false。抄十遍的代价不只是行数——修一处 bug 要记得改十处，
// 而漏掉的那一处不会立刻报错，只会让某一场战役在某个 seed 上悄悄不同。
//
// 这里按「保留原语义」的原则并存几个变体，而不是强行统一：
// 统一语义是重构，会改行为；抽公用件只该省掉复制，不该改结果。
// 所以同名函数在语义有分歧时给两个名字（orderTo / orderToMarch），
// 迁移时按原实现逐字对应着选。
//
// 铁的验收线：packages/content/test/fingerprint.test.ts 的 324 行指纹必须逐字不变。

import type { OpsArmyState, OpsNarrative, OpsState, OpsTask, SourceId } from '@aiwar/sim'
import { addReport, armiesOf, clamp, shortestRoute } from '@aiwar/sim'

/** 战报语料池：key → 若干可替换 {占位符} 的句子 */
export type Corpus = Record<string, string[]>

/** 按 id 取部队（可能已覆灭，调用方自己判 removed） */
export function armyById(state: OpsState, id: string): OpsArmyState | undefined {
  return state.armies[id]
}

/** 按 id 取仍活着的部队；已覆灭一律当不存在 */
export function living(state: OpsState, id: string): OpsArmyState | undefined {
  const a = state.armies[id]
  return a && !a.removed ? a : undefined
}

/** 该决策节点是否已决 */
export function hasNode(state: OpsState, id: string): boolean {
  return state.resolvedNodes.includes(id)
}

/** 玩家一方现存兵力合计（跳过已覆灭） */
export function playerTroops(state: OpsState): number {
  return armiesOf(state, state.playerFaction).reduce((s, a) => s + (a.removed ? 0 : a.troops), 0)
}

/** 某个势力的现存兵力合计（跳过已覆灭） */
export function troopsOf(state: OpsState, faction: string): number {
  return armiesOf(state, faction).reduce((s, a) => s + (a.removed ? 0 : a.troops), 0)
}

/** 某势力是否有部队在某城 */
export function atCity(state: OpsState, faction: string, city: string): boolean {
  return armiesOf(state, faction).some(a => a.pos.kind === 'city' && a.pos.city === city)
}

/** 两城之间的行军日数（路网最短路的边数） */
export function distCity(state: OpsState, a: string, b: string): number {
  return shortestRoute(state.roads, a, b).length
}

/** 部队当前所在城；在野则 undefined */
export function cityOf(a: OpsArmyState | undefined): string | undefined {
  return a && a.pos.kind === 'city' ? a.pos.city : undefined
}

/** 部队当前驻地：在城取城，在路取去向外城——holdAll 用它算「就地驻守」的目标 */
export function hereOf(a: OpsArmyState): string | undefined {
  return a.pos.kind === 'city' ? a.pos.city : a.pos.to
}

/**
 * 直接写军令：不判「是否已在目标城」，但跳过已覆灭部队。
 * guiling 的 setOrder/orderTo 走这条（它们自己手工判 removed）。
 */
export function setOrder(state: OpsState, a: OpsArmyState | undefined, task: OpsTask, target?: string): void {
  if (!a || a.removed) return
  a.order = { task, target, sinceTick: state.tick, arrived: false, waitTicks: 0 }
  a.route = []
}

/** 已覆灭部队保持原样，否则直接写军令（moveToward 的「不判是否已在目标城」变体） */
export function moveTowardRaw(state: OpsState, a: OpsArmyState, target: string, task: OpsTask = 'march'): void {
  if (a.removed) return
  setOrder(state, a, task, target)
}

/**
 * 行军令：已在目标城就跳过（避免把「抵达后驻守」冲成「原地行军」），
 * 已覆灭部队跳过。tashan/feishui/ningyuan/suiyang 等的 moveToward 走这条。
 */
export function moveToward(state: OpsState, a: OpsArmyState, target: string, task: OpsTask = 'march'): void {
  if (a.removed) return
  if (task === 'march' && a.pos.kind === 'city' && a.pos.city === target) return
  setOrder(state, a, task, target)
}

/**
 * 原地驻守（chibi 的 holdAt 语义：target 为空、arrived 直接置 true）。
 * 与 setOrder('hold', 当前城) 在盘面上不同，迁移时按原实现选，不要混用。
 */
export function holdAt(state: OpsState, a: OpsArmyState): void {
  if (a.removed) return
  a.order = { task: 'hold', target: undefined, sinceTick: state.tick, arrived: true, waitTicks: 0 }
  a.route = []
}

/** 给一批部队写军令（setOrder 语义：不跳过「已在目标城」） */
export function orderTo(state: OpsState, ids: readonly string[], target: string, task: OpsTask = 'march'): void {
  for (const id of ids) setOrder(state, armyById(state, id), task, target)
}

/** 给一批部队写行军令（moveToward 语义：已在目标城则原地不动） */
export function orderToMarch(state: OpsState, ids: readonly string[], target: string, task: OpsTask = 'march'): void {
  for (const id of ids) {
    const a = armyById(state, id)
    if (a) moveToward(state, a, target, task)
  }
}

/** 全部玩家部队开往某地 */
export function orderAll(state: OpsState, target: string, task: OpsTask = 'march'): void {
  for (const a of armiesOf(state, state.playerFaction)) moveToward(state, a, target, task)
}

/** 全部玩家部队就地驻守 */
export function holdAll(state: OpsState, task: OpsTask = 'hold'): void {
  for (const a of armiesOf(state, state.playerFaction)) {
    if (a.removed) continue
    const here = hereOf(a)
    if (here) moveToward(state, a, here, task)
  }
}

/** 批量调士气（clamp 5..100，跳过已覆灭） */
export function moraleOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = living(state, id)
    if (a) a.morale = clamp(a.morale + delta, 5, 100)
  }
}

/** 批量调疲劳（clamp 0..100，跳过已覆灭） */
export function fatigueOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = living(state, id)
    if (a) a.fatigue = clamp(a.fatigue + delta, 0, 100)
  }
}

/**
 * 累加一个 vars 计数并夹住范围。
 * 各役原本的夹取范围不一（±99 / ±999 / 0..100），迁移时必须把原范围显式传进来：
 * 范围变了就是行为变了，指纹会当场变红。
 */
export function bump(state: OpsState, key: string, delta: number, min = -99, max = 99): void {
  state.vars[key] = clamp((state.vars[key] ?? 0) + delta, min, max)
}

/** 读 vars 里的数值，缺省按 fallback */
export function numVar(state: OpsState, key: string, fallback = 0): number {
  const x = state.vars[key]
  return typeof x === 'number' ? x : fallback
}

/** 每日一次的路标：同 tag 只在第一次返回 true */
export function once(state: OpsState, tag: string): boolean {
  const key = 'said:' + tag
  if (state.vars[key]) return false
  state.vars[key] = 1
  return true
}

/** 结束本局 */
export function endState(state: OpsState, id: string): void {
  state.over = true
  state.endingId = id
}

/** 去掉相邻重复行（战报尾行去重用） */
export function dedupeLines(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) if (out[out.length - 1] !== line) out.push(line)
  return out
}

/** 城名：查不到就退回 id 或给定兜底词 */
export function nameOf(state: OpsState, id: string | undefined, fallback: string): string {
  return id ? state.cities[id]?.name ?? id : fallback
}

/** 把 {key} 占位符替换成 params 里的值 */
export function fillTemplate(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_m: string, k: string) => params[k] ?? '')
}

/**
 * 本役语料兜底：先问 narrator（它可能已经合并了通用池 + 本役池），
 * 取不到再用本役语料直接挑。salt 必须严格按调用顺序自增——
 * 它就是「同一 seed 复现同一句话」的杠杆，顺序一变指纹就变。
 */
export function corpusLine(
  state: OpsState,
  narrative: OpsNarrative,
  corpus: Corpus,
  kind: string,
  params: Record<string, string> = {},
): string {
  const salt = state.narrativeSalt++
  const fromNarrator = narrative.line(kind, params, salt)
  if (fromNarrator) return fromNarrator
  const pool = corpus[kind]
  if (pool && pool.length > 0) {
    return fillTemplate(pool[Math.abs(salt) % pool.length] ?? pool[0] ?? '', params)
  }
  return ''
}

/** 战报投递：text 为空时用「某方向有新的军情」兜底（guiling/feishui/chibi/suiyang 的 say） */
export function saySoft(
  state: OpsState,
  narrative: OpsNarrative,
  corpus: Corpus,
  source: SourceId,
  place: string,
  kind: string,
  params: Record<string, string> = {},
  confidence: 'high' | 'mid' | 'low' = 'mid',
  delay = 0,
  important = true,
): void {
  const text = corpusLine(state, narrative, corpus, kind, params) || place + '方面有新的军情。'
  addReport(state, source, place, text, confidence, delay, important)
}

/** 战报投递：text 为空就整条不发（tashan/ningyuan 的 report） */
export function sayOnlyIfAny(
  state: OpsState,
  narrative: OpsNarrative,
  corpus: Corpus,
  source: SourceId,
  place: string,
  kind: string,
  params: Record<string, string> = {},
  confidence: 'high' | 'mid' | 'low' = 'mid',
  delay = 0,
  important = true,
): void {
  const text = corpusLine(state, narrative, corpus, kind, params)
  if (text) addReport(state, source, place, text, confidence, delay, important)
}

/**
 * 评级换算：总分 → S/A/B/C/D。
 *
 * 十役原本各写一遍同一串阈值，集中在这里改一处即可。`sThreshold` 是唯一允许的差异：
 * 淮海把 S 的门槛设成 80（那役的分部打分本来就偏高，75 会让「全胜」轻易变 S），
 * 其余九役都是 75。差异写成参数而不是各写一遍阈值，是为了让「谁改了评级口径」
 * 在调用点一眼看得见——历史回归用例会按这个口径核对每一役的评级。
 */
export function gradeOf(total: number, sThreshold = 75): 'S' | 'A' | 'B' | 'C' | 'D' {
  return total >= sThreshold ? 'S' : total >= 66 ? 'A' : total >= 54 ? 'B' : total >= 40 ? 'C' : 'D'
}

/** 各役的 S 门槛：只有显式登记在这里的役与默认值不同 */
export const S_THRESHOLD_BY_PACK: Record<string, number> = {
  'huaihai-1948': 80,
}

/** 按战役 id 取 S 门槛 */
export function sThresholdOf(packId: string): number {
  return S_THRESHOLD_BY_PACK[packId] ?? 75
}

/**
 * 结局文案查表：endingId 命中则用之，否则退回 fallbackId（通常是 stalemate）。
 * 十役原本各写一遍「endings[id ?? 'stalemate'] ?? endings.stalemate!」。
 */
export function endingOf(
  endings: Record<string, { title: string; text: string }>,
  endingId: string | null,
  fallbackId: string,
): { title: string; text: string } {
  return endings[endingId ?? fallbackId] ?? endings[fallbackId] ?? { title: '', text: '' }
}
