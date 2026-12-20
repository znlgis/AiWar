// 军前机宜短决策：在关键节点之间提供有后果的小型取舍，延长有效时长而非空转。
// 与战役规则解耦：效果只使用通用资源/状态，不改战役专属旗标或战果判定。
import type { DecisionNodeDef, DifficultyId } from './types.js'
import type { OpsCampaign, OpsState } from './opsTypes.js'
import { clamp } from './rng.js'

const DEFAULT_EXTRA: Record<DifficultyId, number> = { hist: 6, normal: 9, hard: 12, hell: 15 }

/** 各役延长后的硬性兜底日：基础规则上限 + 难度增量，留给节奏扩容与收束。 */
export function pacingOffset(campaign: OpsCampaign, difficulty: DifficultyId): number {
  return campaign.pacing?.extraDays?.[difficulty] ?? DEFAULT_EXTRA[difficulty]
}

/** 将规则里写死的阶段/终局兜底日按难度延后；只用于 checkEnd 与 triggerNode 的硬阈值。 */
export function pacedDay(state: OpsState, campaign: OpsCampaign, base: number): number {
  return base + pacingOffset(campaign, state.difficulty)
}

export function memoInterval(campaign: OpsCampaign): number {
  return campaign.pacing?.memoEvery ?? 0
}

/** 难度越高，军前短议越频：史实档留给玩家把注意力放在大决断，地狱档要在多条小岔路间取舍。 */
const DIFFICULTY_GAP: Record<DifficultyId, number> = { hist: 1, normal: 0, hard: -1, hell: -2 }

/** 生成一份贴合当前战局的军前机宜；没有任何可用选项时返回 null。 */
export function buildMemo(state: OpsState, campaign: OpsCampaign, seq: number): DecisionNodeDef | null {
  if (state.over || state.pendingNode) return null
  const armies = state.armyOrder.map(id => state.armies[id]).filter(a => a && !a.removed && a.faction === state.playerFaction)
  if (armies.length === 0) return null
  const tired = armies.reduce((s, a) => s + a.fatigue, 0) / armies.length
  const lowFood = armies.filter(a => a.foodDays < 8).length
  const pressured = state.tokens <= 1
  const weather = campaign.weather.find(w => w.id === state.weather)?.label ?? '晴'
  const options: DecisionNodeDef['options'] = []
  // 选项、说明与结算必须看同一个分支。直接判断 tired 会在平均疲劳只要大于 0
  // 时把「平稳」误记为「疲劳」，令玩家看到的军前机宜与实际结算效果不一致。
  const mode = lowFood > 0 ? 'food' : tired > 38 ? 'tired' : pressured ? 'pressured' : 'calm'
  if (mode === 'food') {
    options.push(
      { id: 'opt1', label: '就地筹粮，续补前线', desc: '从最近的我方城邑调粮：缓解缺粮，但耗一枚军令牌。', hint: '粮足才能久持。' },
      { id: 'opt2', label: '节粮减炊，撑过这几天', desc: '全军省粮：粮荒稍缓，士气略挫。', hint: '不耗军令牌，但军心会受累。' },
      { id: 'opt3', label: '不另调粮，按原计划行动', desc: '不予干预，保全军令牌与士气。', hint: '缺粮的部队须尽快破局。' },
    )
  } else if (mode === 'tired') {
    options.push(
      { id: 'opt1', label: '轮换休整，养精蓄锐', desc: '令疲惫各部就地休整：疲劳下降、士气回升，但进攻节奏放缓。', hint: '休整不耗军令牌。' },
      { id: 'opt2', label: '犒赏三军，提振士气', desc: '耗一枚军令牌筹办犒赏：士气上升，疲劳稍减。', hint: '适合决战前用。' },
      { id: 'opt3', label: '催促进兵，不许喘息', desc: '强令各部继续行动：士气与疲劳承压，换取一枚军令牌。', hint: '攻势不能停，但兵会累。' },
    )
  } else if (mode === 'pressured') {
    options.push(
      { id: 'opt1', label: '整肃军纪，严明号令', desc: '紧缩军纪：士气回升、军令用度稍宽，但疲劳略增。', hint: '号令严明，临阵不乱。' },
      { id: 'opt2', label: '广派斥候，探明虚实', desc: '加强侦察：下一次目击更准，但耗一枚军令牌。', hint: '情报也是军令换来的。' },
      { id: 'opt3', label: '静待时机，不动如山', desc: '不另行动：保存军令牌与体力。', hint: '有时不动也是一种选择。' },
    )
  } else {
    options.push(
      { id: 'opt1', label: '派遣斥候，核验传闻', desc: '再派一批侦察：提高目击概率，但耗一枚军令牌。', hint: '消息越乱，越要核实。' },
      { id: 'opt2', label: '检修辎重，整顿行装', desc: '整备粮车与军械：疲劳下降，士气略升。', hint: '久战之军需要整备。' },
      { id: 'opt3', label: '按既定方略，不另生枝节', desc: '不另作部署：保住军令牌与原有节奏。', hint: '专注主线。' },
    )
  }
  ;(state.memoModes ?? (state.memoModes = {}))['memo-' + seq] = mode
  return {
    id: 'memo-' + seq,
    title: '军前机宜 · ' + campaign.meta.title,
    prompt: '前线又来一批细报：天时' + weather + '，军令牌尚余 ' + state.tokens + ' 枚。趁大战间隙，如何处置这几日军务？',
    options,
    defaultOption: 'opt3',
  }
}

/** 应用军前机宜：通用状态效果，仅影响该短决策本身，不改战役专属胜负旗标。 */
export function applyMemo(state: OpsState, campaign: OpsCampaign, nodeId: string, optionId: string): boolean {
  const armies = state.armyOrder.map(id => state.armies[id]).filter(a => a && !a.removed && a.faction === state.playerFaction)
  if (armies.length === 0) return false
  const key = 'memo:' + nodeId + ':' + optionId
  if (state.vars[key]) return false
  state.vars[key] = 1
  const adjustFood = (d: number) => { for (const a of armies) a.foodDays = clamp(a.foodDays + d, 0, campaign.balance.maxFoodDays) }
  const adjustMorale = (d: number) => { for (const a of armies) a.morale = clamp(a.morale + d, 5, 100) }
  const adjustFatigue = (d: number) => { for (const a of armies) a.fatigue = clamp(a.fatigue + d, 0, 100) }
  const mode = state.memoModes?.[nodeId] ?? 'calm'
  if (mode === 'food') {
    if (optionId === 'opt1') {
      if (state.tokens >= 1) { state.tokens -= 1; adjustFood(4); adjustMorale(0.5) }
      else { adjustMorale(-1); adjustFatigue(1) }
      state.vars.memoRecon = 1
    } else if (optionId === 'opt2') { adjustMorale(-2); adjustFood(1); adjustFatigue(-1) }
    else { adjustFatigue(-2); adjustMorale(1) }
  } else if (mode === 'tired') {
    if (optionId === 'opt1') { adjustFatigue(-8); adjustMorale(1) }
    else if (optionId === 'opt2') {
      if (state.tokens >= 1) { state.tokens -= 1; adjustMorale(4); adjustFatigue(-4) }
      else { adjustMorale(1); adjustFatigue(-1) }
    } else { state.tokens = clamp(state.tokens + 1, 0, 3); adjustMorale(-1); adjustFatigue(4) }
  } else if (mode === 'pressured') {
    if (optionId === 'opt1') { adjustMorale(2); adjustFatigue(1); adjustFood(1) }
    else if (optionId === 'opt2') {
      if (state.tokens >= 1) { state.tokens -= 1; state.vars.memoRecon = 1; state.vars.scouting = 1 }
      else { adjustMorale(-1); state.vars.memoRecon = 1 }
    } else { adjustFatigue(-2); adjustMorale(0.5) }
  } else {
    if (optionId === 'opt1') {
      if (state.tokens >= 1) { state.tokens -= 1; state.vars.memoRecon = 1; state.vars.scouting = 1 }
      else { adjustMorale(-1); state.vars.memoRecon = 1 }
    } else if (optionId === 'opt2') { adjustFatigue(-5); adjustMorale(1) }
    else { adjustFatigue(-1); adjustMorale(1) }
  }
  return true
}

/** 在当日末尾检查是否该弹军前机宜；返回新节点 id 或 null。 */
export function maybeQueueMemo(state: OpsState, campaign: OpsCampaign): string | null {
  const every = memoInterval(campaign)
  if (every <= 0 || state.over || state.pendingNode) return null
  const step = Math.max(3, every + DIFFICULTY_GAP[state.difficulty])
  const next = state.nextMemoTick ?? step
  if (state.tick < next || state.resolvedNodes.length === 0) return null
  const seq = Object.keys(state.memoNodes ?? {}).length + 1
  const node = buildMemo(state, campaign, seq)
  state.nextMemoTick = state.tick + step
  if (!node) return null
  ;(state.memoNodes ?? (state.memoNodes = {}))[node.id] = node
  state.pendingNode = node.id
  return node.id
}

/** 查战役内或动态军前机宜节点。 */
export function findDecisionNode(state: OpsState, campaign: OpsCampaign, nodeId: string): DecisionNodeDef | undefined {
  return campaign.decisions.find(d => d.id === nodeId) ?? state.memoNodes?.[nodeId]
}
