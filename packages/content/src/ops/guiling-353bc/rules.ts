import type {
  OpsArmyState, OpsBattle, OpsCityState, OpsNarrative, OpsRules, OpsScore, OpsState, OpsTask, ScorePart, SourceId,
} from '@aiwar/sim'
import { addReport, armiesOf, clamp, damageArmy, makeRng, shortestRoute } from '@aiwar/sim'
import { GUILING_CORPUS } from './corpus.js'

// ---------------- 常量 ----------------
const QI = 'qi'
const WEI = 'wei'
const HANDAN = 'handan'
const DALIANG = 'daliang'
const GUILING = 'guiling'
const PUYANG = 'puyang'
const PINGLING = 'pingling'
const PINGLU = 'pinglu'
const DINGTAO = 'dingtao'
/** 大梁受威胁累计到该值，魏廷强令庞涓回师（legacy 的 returnOrderThreshold） */
const RETURN_ORDER_THRESHOLD = 42
/** 大梁受威胁程度每日自然衰减（魏人对齐军动向的紧张随时间钝化） */
const WEI_PRESSURE_DECAY = 0.45
/** 战役上限：docs/09 要求 45–90 日内必须能结束 */
const MAX_TICKS = 90
/**
 * 中军的「西进—梁郊—桂陵」走廊。引擎的行军是「最近路 + 逐城推进」，
 * 从临淄去大梁的最短路会走平陵（平陵有魏军守备，过境就开打），而这条走廊是
 * 济水—濮水—桂陵道：既是史书里齐军西进的实际方向，也让中军在回师之战前
 * 正好走到伏击点附近。只在玩家选了「隐蔽趋大梁」这条路时才显式指定。
 */
const MAIN_CORRIDOR = ['linzi', 'gaotang', 'pinglu', 'juan', 'puyang', 'guiling', 'daliang']

// ---------------- 小工具 ----------------
function army(state: OpsState, id: string): OpsArmyState | undefined {
  return state.armies[id]
}
/** 只返回还活着的部队：规则会在任意局面下被调用，已覆灭的部队一律跳过 */
function living(state: OpsState, id: string): OpsArmyState | undefined {
  const a = state.armies[id]
  return a && !a.removed ? a : undefined
}
function has(state: OpsState, id: string): boolean {
  return state.resolvedNodes.includes(id)
}
function bump(state: OpsState, key: string, delta: number): void {
  state.vars[key] = clamp((state.vars[key] ?? 0) + delta, -99, 99)
}
function atCity(state: OpsState, id: string, city: string): boolean {
  const a = living(state, id)
  return !!a && a.pos.kind === 'city' && a.pos.city === city
}
function qiAt(state: OpsState, city: string): boolean {
  return armiesOf(state, QI).some(a => a.pos.kind === 'city' && a.pos.city === city)
}
function qiNear(state: OpsState, city: string, hops: number): boolean {
  return armiesOf(state, QI).some(a => {
    if (a.pos.kind !== 'city') return false
    return shortestRoute(state.roads, a.pos.city, city).length <= hops
  })
}
function qiStrongNear(state: OpsState, city: string, hops: number, minTroops: number): boolean {
  return armiesOf(state, QI).some(a => {
    if (a.pos.kind !== 'city') return false
    if (a.troops < minTroops) return false
    return shortestRoute(state.roads, a.pos.city, city).length <= hops
  })
}
function moraleOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = living(state, id)
    if (a) a.morale = clamp(a.morale + delta, 5, 100)
  }
}
function fatigueOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = living(state, id)
    if (a) a.fatigue = clamp(a.fatigue + delta, 0, 100)
  }
}
function setOrder(state: OpsState, a: OpsArmyState | undefined, task: OpsTask, target: string): void {
  if (!a || a.removed) return
  a.order = { task, target, sinceTick: state.tick, arrived: false, waitTicks: 0 }
  a.route = []
}
function orderTo(state: OpsState, ids: readonly string[], target: string, task: OpsTask = 'march'): void {
  for (const id of ids) setOrder(state, army(state, id), task, target)
}
/**
 * 中军沿走廊西进。给部队预置 route 会让引擎按「走廊顺序」逐城推进，
 * 而不是每天重新算一遍最短路（否则中军会拐去平陵，被平陵守军拖住）。
 */
function orderMainWest(state: OpsState, target: string, task: OpsTask = 'march'): void {
  const main = living(state, 'qi-zhongjun')
  if (!main) return
  if (main.pos.kind === 'city' && main.pos.city === target) {
    setOrder(state, main, 'hold', target)
    return
  }
  setOrder(state, main, task, target)
  const here = main.pos.kind === 'city' ? main.pos.city : main.pos.to
  const idx = MAIN_CORRIDOR.indexOf(here)
  if (idx >= 0 && target === DALIANG) {
    const route = MAIN_CORRIDOR.slice(idx + 1)
    if (route.length > 0) main.route = route
  }
}
/** 其余齐军就地驻守（hold 不耗军令牌） */
function holdOthers(state: OpsState, keep: readonly string[]): void {
  for (const a of armiesOf(state, QI)) {
    if (keep.includes(a.id)) continue
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.to
    setOrder(state, a, 'hold', here)
  }
}
function handanRatio(state: OpsState): number {
  const handan = state.cities[HANDAN]
  if (!handan) return 1
  return handan.garrison / Math.max(1, handan.initialGarrison)
}

// ---------------- 语料 ----------------
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '')
}
/**
 * 取一条战报正文：先问 narrator，取不到再用本役语料兜底。
 * rules 会被单测直接调用（decisions/allcampaigns 自己 new 了 makeOpsNarrator()），
 * 那层没有本役专属 key，若不兜底，guiling.* 这类新 key 会静默返回空串。
 */
function sayLine(state: OpsState, narrative: OpsNarrative, kind: string, params: Record<string, string> = {}): string {
  const salt = state.narrativeSalt++
  const fromNarrator = narrative.line(kind, params, salt)
  if (fromNarrator) return fromNarrator
  const pool = GUILING_CORPUS[kind]
  if (pool && pool.length > 0) {
    const picked = pool[Math.abs(salt) % pool.length] ?? pool[0] ?? ''
    return fill(picked, params)
  }
  return ''
}
function say(
  state: OpsState, narrative: OpsNarrative, source: SourceId, place: string, kind: string,
  params: Record<string, string>, confidence: 'high' | 'mid' | 'low', delay = 0, important = true,
): void {
  const text = sayLine(state, narrative, kind, params) || place + '方面有新的军情。'
  addReport(state, source, place, text, confidence, delay, important)
}

// ---------------- 大梁威胁与回师（本役两个核心机制） ----------------

/**
 * 一支齐军对大梁的威胁值。照 legacy politicsTick 的算法：抵近国都最重，
 * 一至二日路程次之，深入魏境再次之。兵力按 3 万为 1 个单位折算权重。
 */
function threatOf(state: OpsState, a: OpsArmyState): number {
  const here = a.pos.kind === 'city' ? a.pos.city : a.pos.from
  if (!here) return 0
  const weight = clamp(a.troops / 30000, 0.12, 1.6)
  if (here === DALIANG) return 8 * weight
  const hops = shortestRoute(state.roads, here, DALIANG).length
  if (hops <= 1) return 5 * weight
  if (hops <= 2) return 3 * weight
  return state.cities[here]?.owner === WEI ? 1 * weight : 0
}

/** campaign 只用到 difficulty，抽一个小接口避免把整包类型摊进来 */
interface DifficultyLike {
  difficulty: Record<OpsState['difficulty'], { feintBreakChance: number }>
}

/**
 * 庞涓回师：走桂陵道还是濮水渡。
 *
 * - 走桂陵道（returnRoute=1）：邯郸—濮阳—桂陵—大梁，正好穿过齐军预设的伏击点；
 * - 走濮水渡（returnRoute=2）：邯郸—濮阳—鄄—平陆—平陵—大梁，绕开桂陵，多走四日。
 *
 * 走哪条由「佯动是否被识破」决定：n2 选 opt3（中军隐蔽行军）时，魏军斥候摸不到
 * 齐军主力所在，只有在困难/地狱难度下才可能识破；明着走的佯动则直接按难度
 * feintBreakChance 判定。识破与 seed 绑定，同一 seed 复算结果一致。
 */
function startReturn(state: OpsState, campaign: DifficultyLike, narrative: OpsNarrative): void {
  const wei = living(state, 'wei-pangjuan')
  if (!wei) return
  state.flags.pangjuanReturning = 1
  state.vars.pangjuanReturnSince = state.tick
  const diff = campaign.difficulty[state.difficulty]
  const hidden = state.flags.hiddenMarch === 1
  const seenP = hidden ? Math.max(0, diff.feintBreakChance - 0.2) * 1.2 : diff.feintBreakChance
  const rng = makeRng(state.seed, state.tick)
  const seen = rng('seenThrough') < seenP
  const urgent = (state.vars.weiPressure ?? 0) >= 78
  setOrder(state, wei, 'march', DALIANG)
  if (seen) {
    state.vars.returnRoute = 2
    // 濮水渡：濮阳渡濮水，再沿济水东行，经鄄、平陆、平陵回大梁
    wei.route = [PUYANG, 'juan', 'pinglu', PINGLING, DALIANG]
    state.flags.pangjuanSawThrough = 1
    say(state, narrative, 'scout', '邯郸', 'politics.return', {}, 'mid', 1, true)
    say(state, narrative, 'counsel', '军前', 'counsel.intel', {}, 'mid', 1, false)
    state.log.push('第' + (state.tick + 1) + '日：魏军自邯郸东返，斥候报其取濮水北道')
  } else {
    state.vars.returnRoute = 1
    wei.route = [PUYANG, GUILING, DALIANG]
    say(state, narrative, 'scout', '邯郸', urgent ? 'politics.return_fast' : 'politics.return', {}, 'mid', 1, true)
    state.log.push('第' + (state.tick + 1) + '日：魏军自邯郸东返' + (urgent ? '，倍日并行' : '') + '，取桂陵道')
  }
}

/** 庞涓入大梁：主力回防国都，收编散卒加强城守 */
function weiArrivesHome(state: OpsState, narrative: OpsNarrative): void {
  const wei = living(state, 'wei-pangjuan')
  if (!wei) return
  state.flags.weiHome = 1
  const daliang = state.cities[DALIANG]
  if (daliang) daliang.garrison += Math.round(wei.troops * 0.8)
  wei.removed = true
  wei.troops = 0
  wei.inBattle = null
  say(state, narrative, 'court', '大梁', 'guiling.wei_home', {}, 'mid', 1, true)
  state.log.push('第' + (state.tick + 1) + '日：庞涓收残部入大梁，魏军主力回防国都')
}

/** 判定一场战斗的胜方属于哪个势力 */
function winnerFaction(state: OpsState, battle: OpsBattle, winner: 'attacker' | 'defender' | 'draw'): string | undefined {
  const ids = winner === 'attacker' ? battle.attackerIds : winner === 'defender' ? battle.defenderIds : []
  for (const id of ids) {
    const a = state.armies[id]
    if (a) return a.faction
  }
  return undefined
}

// ---------------- 规则 ----------------
const rules: OpsRules = {
  id: 'guiling-353bc',

  opening(state, campaign, narrative): void {
    say(state, narrative, 'deserter', '邯郸', 'opening.siege', {}, 'mid', 0, true)
    say(state, narrative, 'envoy', '临淄', 'opening.envoy', {}, 'high', 0, true)
    say(state, narrative, 'note', '临淄', 'opening.gather', {}, 'high', 0, false)
    say(state, narrative, 'court', '军前', 'opening.situation', {}, 'high', 0, true)
    say(state, narrative, 'counsel', '临淄', 'counsel.strategy', {}, 'mid', 0, false)
    // 状态变量清零：保证同一 seed 从 createOpsState 直接重跑（不调 opening）也能得到同样结果
    state.vars.weiPressure = state.vars.weiPressure ?? 0
    state.vars.chuCommitTick = state.vars.chuCommitTick ?? 0
    state.vars.qinCommitTick = state.vars.qinCommitTick ?? 0
    void campaign
  },

  triggerNode(state, campaign): string | null {
    const day = state.tick
    // 严格顺序 + 天数兜底：每个节点都要求前一个已决，漏了前置会导致节点乱序。
    if (!has(state, 'n1') && day >= 3) return 'n1'
    if (!has(state, 'n2') && has(state, 'n1') && day >= 8) return 'n2'
    if (!has(state, 'n3') && has(state, 'n2') && (qiAt(state, PINGLING) || qiAt(state, 'xiangling') || qiNear(state, PINGLING, 1) || day >= 18)) return 'n3'
    if (!has(state, 'n4') && has(state, 'n3') && (handanRatio(state) < 0.92 || day >= 16)) return 'n4'
    if (!has(state, 'n5') && has(state, 'n4')
      && (qiStrongNear(state, DALIANG, 2, 15000) || qiAt(state, DALIANG) || (state.vars.weiPressure ?? 0) >= RETURN_ORDER_THRESHOLD || day >= 26)) return 'n5'
    if (!has(state, 'n6') && has(state, 'n5')
      && (state.flags.weiOrderedReturn === 1 || state.flags.pangjuanReturning === 1 || day >= 40)) return 'n6'
    if (!has(state, 'n7')) {
      const decisive = state.flags.weiArmyBroken === 1 || state.flags.weiHome === 1
      if (decisive && state.battles.length === 0) return 'n7'
      // 战事拖到五旬之后：即使没有分出胜负，也要给玩家一个战后处置的决断
      if (day >= 55) return 'n7'
    }
    void campaign
    return null
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    switch (nodeId) {
      // n1 救不救赵：三个选项都要在盘面上留痕（旗标 + 军令牌）。
      case 'n1': {
        state.flags.n1 = 1
        if (optionId === 'opt1') {
          state.flags.rescue = 1
          state.tokens = clamp(state.tokens + 2, 0, 3)
          say(state, narrative, 'court', '临淄', 'counsel.strategy', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.flags.delay = 1
          state.tokens = clamp(state.tokens + 1, 0, 3)
          say(state, narrative, 'court', '临淄', 'politics.zhao', {}, 'mid', 1, false)
        } else {
          state.flags.abandon = 1
          say(state, narrative, 'court', '临淄', 'politics.zhao', {}, 'mid', 1, true)
        }
        break
      }
      // n2 出兵方略：opt3 是中军的隐蔽行军，直接决定后面能不能吃到桂陵伏击。
      case 'n2': {
        state.flags.n2 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          orderTo(state, ['qi-zhongjun', 'qi-gaotang', 'qi-qicheng'], HANDAN)
        } else if (optionId === 'opt2') {
          orderTo(state, ['qi-zhongjun'], PINGLING, 'assault')
          orderTo(state, ['qi-gaotang'], 'xiangling', 'assault')
          orderTo(state, ['qi-qicheng'], PINGLING)
        } else if (optionId === 'opt3') {
          state.flags.hiddenMarch = 1
          orderMainWest(state, DALIANG)
          // 高唐、齐城在平陆列阵、示弱于平陵城下：只到平陆，不真去撞平陵守军，
          // 否则两支偏师会被平陵的守备反复拖住，中军的隐蔽行军也就失去意义。
          orderTo(state, ['qi-gaotang', 'qi-qicheng'], PINGLU, 'feint')
          // 轻车西驰梁郊：沿济水、濮水进至濮阳，在渡口示威，不进城
          orderTo(state, ['qi-qingche'], PUYANG, 'feint')
          const main = living(state, 'qi-zhongjun')
          if (main) main.stealth = 0.62
          say(state, narrative, 'note', '军前', 'guiling.stealth', {}, 'high', 0, true)
        } else {
          state.tokens = clamp(state.tokens + 2, 0, 3)
        }
        break
      }
      // n3 平陵示弱：佯攻是史实走法；真攻是拿人命换威名。
      case 'n3': {
        state.flags.n3 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          orderTo(state, ['qi-zhongjun'], PINGLING, 'assault')
        } else if (optionId === 'opt2') {
          state.flags.feintSuccess = 1
          // 蚁傅佯攻、佯败而退：两军在平陵城下打一个照面就退回平陆，不顿兵坚城
          orderTo(state, ['qi-gaotang', 'qi-qicheng'], PINGLU, 'feint')
          moraleOf(state, ['qi-gaotang', 'qi-qicheng'], -2)
          say(state, narrative, 'counsel', '平陵', 'politics.feint', { place: '平陵' }, 'mid', 0, true)
        } else if (optionId === 'opt3') {
          state.flags.qingcheWest = 1
          orderTo(state, ['qi-qingche'], PUYANG, 'feint')
          // 轻车已抵濮水渡口，魏廷对梁郊的紧张立刻上一档
          bump(state, 'weiPressure', 3)
          say(state, narrative, 'scout', '梁郊', 'intel.march', { place: '梁郊' }, 'mid', 1, true)
        } else {
          state.tokens = clamp(state.tokens + 2, 0, 3)
        }
        break
      }
      // n4 邯郸危局：opt1 是史实——不救邯郸，继续把战火烧到魏都。
      case 'n4': {
        state.flags.n4 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.flags.pressCapital = 1
          orderMainWest(state, DALIANG)
          say(state, narrative, 'court', '军前', 'guiling.pressure', {}, 'mid', 0, true)
        } else if (optionId === 'opt2') {
          orderTo(state, ['qi-zhongjun'], HANDAN)
          fatigueOf(state, ['qi-zhongjun'], 3)
        } else if (optionId === 'opt3') {
          state.flags.feintStrong = 1
          state.tokens = clamp(state.tokens + 1, 0, 3)
          moraleOf(state, ['qi-gaotang', 'qi-qicheng'], 2)
        } else {
          state.flags.urgeChuQin = 1
          if ((state.vars.chuCommitTick ?? 0) <= 0) state.vars.chuCommitTick = state.tick + 6
          if ((state.vars.qinCommitTick ?? 0) <= 0) state.vars.qinCommitTick = state.tick + 8
          say(state, narrative, 'envoy', '临淄', 'politics.chu', {}, 'mid', 1, false)
        }
        break
      }
      // n5 大梁震动：耀兵而不攻城，是「攻其必救」的正解。
      case 'n5': {
        state.flags.n5 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          orderMainWest(state, DALIANG, 'assault')
        } else if (optionId === 'opt2') {
          state.flags.showForce = 1
          orderMainWest(state, DALIANG)
          // 耀兵：焚其城外积聚，魏廷的紧张立刻上一档
          const daliang = state.cities[DALIANG]
          if (daliang) daliang.grain = Math.max(0, daliang.grain - 8)
          bump(state, 'weiPressure', 8)
          say(state, narrative, 'court', '大梁', 'guiling.pressure', {}, 'high', 0, true)
        } else if (optionId === 'opt3') {
          state.flags.cutSupply = 1
          orderTo(state, ['qi-qingche'], GUILING, 'ambush')
          orderMainWest(state, GUILING)
          say(state, narrative, 'counsel', '桂陵', 'guiling.ambush', {}, 'mid', 0, true)
        } else {
          state.flags.feignWeak2 = 1
          orderMainWest(state, PINGLING)
        }
        break
      }
      // n6 回师与伏击：opt1 桂陵设伏（史实）、opt2 濮水渡半渡而击。
      // 哪个选项能吃到满额伏击加成，取决于庞涓最终走哪条路——这正是本役的核心赌局。
      case 'n6': {
        state.flags.n6 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.flags.ambushSite = 1
          orderTo(state, ['qi-zhongjun', 'qi-gaotang', 'qi-qingche'], GUILING, 'ambush')
          holdOthers(state, ['qi-zhongjun', 'qi-gaotang', 'qi-qingche'])
          say(state, narrative, 'counsel', '桂陵', 'guiling.ambush', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.flags.ambushSite = 2
          orderTo(state, ['qi-zhongjun', 'qi-gaotang'], PUYANG, 'ambush')
          holdOthers(state, ['qi-zhongjun', 'qi-gaotang'])
          say(state, narrative, 'counsel', '濮阳', 'guiling.ambush', {}, 'mid', 0, true)
        } else if (optionId === 'opt3') {
          state.flags.headOn = 1
          orderTo(state, ['qi-zhongjun'], GUILING)
          holdOthers(state, ['qi-zhongjun'])
        } else {
          state.flags.keepSiege = 1
          orderTo(state, ['qi-zhongjun'], DALIANG, 'assault')
          holdOthers(state, ['qi-zhongjun'])
        }
        break
      }
      // n7 战后处置：四个收尾方向，直接决定结局分档。
      case 'n7': {
        state.flags.n7 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') state.flags.pursue = 1
        else if (optionId === 'opt2') state.flags.conserve = 1
        else if (optionId === 'opt3') {
          state.flags.takeCities = 1
          orderTo(state, ['qi-zhongjun'], PINGLING, 'assault')
          orderTo(state, ['qi-gaotang', 'qi-qingche'], 'xiangling', 'assault')
        } else {
          state.flags.peace = 1
          say(state, narrative, 'envoy', '临淄', 'politics.zhao', {}, 'mid', 0, true)
        }
        // 战后收兵：把还挂着的行军令清掉，免得部队继续往敌境深处走
        for (const a of armiesOf(state, QI)) {
          a.order = null
          a.route = []
        }
        break
      }
      default:
        break
    }
    void campaign
  },

  aiTick(state, campaign, narrative): void {
    const wei = living(state, 'wei-pangjuan')
    const diff = campaign.difficulty[state.difficulty]
    if (!wei) {
      // 主力已收编入城（回防国都）不算溃散：只有被消灭才是「不复成军」。
      // 这两个旗标会被 checkEnd 分到不同结局（bitter / relief），不能混。
      if (state.flags.weiHome !== 1) state.flags.weiArmyBroken = 1
      return
    }
    // 已抵大梁：若齐军不在城下，就收兵入城、主力转守
    if (wei.pos.kind === 'city' && wei.pos.city === DALIANG && !qiAt(state, DALIANG)) {
      weiArrivesHome(state, narrative)
      return
    }
    // 未受回师令：全力攻邯郸（围城损耗由引擎的 siegeTick 处理）
    if (state.flags.weiOrderedReturn !== 1) {
      if (!wei.order || wei.order.task !== 'assault') setOrder(state, wei, 'assault', HANDAN)
      return
    }
    // 已受令、尚未拔营：庞涓可能抗命再攻一攻（progress 越深越不肯走，最多拖两次）
    if (state.flags.pangjuanReturning !== 1) {
      const progress = 1 - handanRatio(state)
      const delays = state.vars.pangjuanDelays ?? 0
      const rng = makeRng(state.seed, state.tick)
      const defyChance = Math.max(0.15, 0.5 + progress * 0.4 - diff.feintBreakChance * 0.15)
      if (progress > 0.58 && delays < 2 && rng('defy') < defyChance) {
        state.vars.pangjuanDelays = delays + 1
        say(state, narrative, 'court', '邯郸', 'politics.delay', {}, 'mid', 1, true)
        state.log.push('第' + (state.tick + 1) + '日：庞涓接令而按兵不动，仍督军攻邯郸')
        if (!wei.order || wei.order.task !== 'assault') setOrder(state, wei, 'assault', HANDAN)
        return
      }
      startReturn(state, campaign, narrative)
      return
    }
    // 回师途中军令丢失：重新上令，别让主力原地发呆
    if (!wei.order && !wei.inBattle) setOrder(state, wei, 'march', DALIANG)
  },

  /**
   * 每日结算：大梁威胁 → 魏廷促战 → 楚秦牵制 → 围城进展 → 魏军目击 → 隐蔽行军维持。
   * 威压值放在这里算（引擎的 onTick 在所有 tick 之后、checkEnd 之前调用），
   * 这样 triggerNode 与 aiTick 读到的都是当日最新值。
   */
  onTick(state, campaign, narrative): void {
    let threat = 0
    for (const a of armiesOf(state, QI)) threat += threatOf(state, a)
    if (state.cities[DALIANG]?.besieged) threat += 8
    const before = state.vars.weiPressure ?? 0
    const pressure = clamp(before + threat - WEI_PRESSURE_DECAY, 0, 100)
    state.vars.weiPressure = pressure
    // 只有玩家先在梁郊摆出架势（n5 已决），魏廷的促战才会真的落到庞涓头上：
    // 否则高唐、齐城两支偏师在平陵的佯攻就足以逼魏王下诏，回师的时序会整个错位。
    if (state.flags.weiOrderedReturn !== 1 && has(state, 'n5') && pressure >= RETURN_ORDER_THRESHOLD) {
      state.flags.weiOrderedReturn = 1
      say(state, narrative, 'court', '大梁', 'politics.order_return', {}, 'high', 1, true)
      state.log.push('第' + (state.tick + 1) + '日：大梁告急，魏王强令庞涓回师')
    }
    // 楚、秦出兵牵制：压力额外上涨，魏国东西两线同时吃紧
    const chu = state.vars.chuCommitTick ?? 0
    if (chu > 0 && state.tick >= chu) {
      state.vars.weiPressure = clamp((state.vars.weiPressure ?? 0) + 1.4, 0, 100)
      if (state.tick === chu) {
        say(state, narrative, 'envoy', '南线', 'politics.chu', {}, 'mid', 2, false)
        state.log.push('第' + (state.tick + 1) + '日：楚军北上，魏国南线告急')
      }
    }
    const qin = state.vars.qinCommitTick ?? 0
    if (qin > 0 && state.tick >= qin) {
      state.vars.weiPressure = clamp((state.vars.weiPressure ?? 0) + 1.1, 0, 100)
      if (state.tick === qin) {
        say(state, narrative, 'envoy', '西线', 'politics.qin', {}, 'mid', 2, false)
        state.log.push('第' + (state.tick + 1) + '日：秦军攻魏河西，魏国西线吃紧')
      }
    }
    // 邯郸围城进展：每四天一条，让「邯郸还能撑多久」在战报流里看得见
    const handan = state.cities[HANDAN]
    if (handan && handan.besieged && state.tick % 4 === 0) {
      const ratio = handanRatio(state)
      const level = ratio > 0.6 ? '城防尚固' : ratio > 0.4 ? '城防渐危' : '城防将破'
      say(state, narrative, 'deserter', handan.name, 'siege.progress', { city: handan.name, level }, 'mid', 2, false)
    }
    // 魏军主力的目击：三天一条，兵力只报档位（情报不是账本）
    const wei = living(state, 'wei-pangjuan')
    if (wei && state.tick % 3 === 0) {
      const pos = wei.pos
      const place = pos.kind === 'city'
        ? (state.cities[pos.city]?.name ?? '魏境')
        : (state.roads.find(r => r.id === pos.road)?.name ?? '魏境道上')
      const band = wei.troops > 50000 ? '数万' : wei.troops > 20000 ? '万余' : wei.troops > 8000 ? '数千' : '不详'
      const confidence = state.difficulty === 'hard' || state.difficulty === 'hell' ? 'low' : 'mid'
      say(state, narrative, 'scout', place, 'intel.sighting', { place, band }, confidence, 1, false)
    }
    // 隐蔽行军：只要中军还没暴露，就维持高隐蔽度（applyOpsOrders 会把 stealth 打回 0.2，
    // 所以这里每天兜一次，保证「昼伏夜行」在整段行军里都算数）
    if (state.flags.hiddenMarch === 1) {
      const main = living(state, 'qi-zhongjun')
      if (main) main.stealth = Math.max(main.stealth, 0.62)
    }
    // 伏击中段的持续消耗：桂陵道把魏军的行军纵队拉长，齐军伏兵每天截一段。
    // 引擎的胜负判定里有「兵力跌到开战时的 70% 即溃」这条线，兵力不下真格打不下来；
    // 这一笔额外杀伤就是「辎重尽弃、人马自相践踏」在数值上的体现，只在本役的
    // 伏击战、且伏击点与魏军所走路线对得上时才发生。
    const ambushBattle = state.battles.find(b => b.ambush && (b.city === GUILING || b.city === PUYANG))
    if (ambushBattle) {
      const routeNow = state.vars.returnRoute ?? 1
      const hit = (ambushBattle.city === GUILING && routeNow === 1) || (ambushBattle.city === PUYANG && routeNow === 2)
      const weiNow = living(state, 'wei-pangjuan')
      if (hit && weiNow) {
        damageArmy(weiNow, 0.035, state)
        weiNow.morale = clamp(weiNow.morale - 1.5, 5, 100)
        if (state.tick % 2 === 0) {
          say(state, narrative, 'border', ambushBattle.place, 'guiling.ambush', {}, 'high', 0, false)
        }
      }
    }
    // 桂陵道上待伏的部队：每三天一条，提醒玩家伏兵还在等
    if (state.flags.ambushSite === 1 && state.tick % 3 === 0
      && (qiAt(state, GUILING) || living(state, 'qi-zhongjun')?.pos.kind === 'road')) {
      say(state, narrative, 'note', '桂陵', 'guiling.ambush', {}, 'low', 1, false)
    }
    // 赵使催问：邯郸还撑着的时候，赵国的态度也要在战报里出现
    if (handan && handan.owner === 'zhao' && state.tick % 9 === 0 && state.tick > 0) {
      say(state, narrative, 'envoy', '邯郸', 'politics.zhao', {}, 'low', 1, false)
    }
    void campaign
  },

  onBattleResolved(state, campaign, battle, winner, narrative): void {
    void campaign
    const wonBy = winnerFaction(state, battle, winner)
    void PINGLING
    void PINGLU
    // 大梁城下的战斗：魏廷震动加剧，逼回师的时钟走快一点
    if (!battle.ambush) {
      if (battle.city === DALIANG) bump(state, 'weiPressure', 4)
      return
    }
    const route = state.vars.returnRoute ?? 1
    const matched = (battle.city === GUILING && route === 1) || (battle.city === PUYANG && route === 2)
    const weiAtEnd = state.armies['wei-pangjuan']
    const weiHurt = !!weiAtEnd && weiAtEnd.troops <= weiAtEnd.initialTroops * 0.78
    // 平局但魏军已被打残：行军纵队被截断的仗，不能算伏击落空
    if (wonBy !== QI && !(matched && winner === 'draw' && weiHurt)) {
      state.flags.ambushMiss = 1
      say(state, narrative, 'border', battle.place, 'guiling.ambush_miss', { place: battle.place }, 'mid', 0, true)
      state.log.push('第' + (state.tick + 1) + '日：' + battle.place + '伏击未成，魏军脱走')
      return
    }
    if (!matched) {
      // 伏击点与魏军所走路线不合：伏兵扑空，只能算一场遭遇战
      state.flags.ambushMiss = 1
      say(state, narrative, 'border', battle.place, 'guiling.ambush_miss', { place: battle.place }, 'mid', 0, true)
      state.log.push('第' + (state.tick + 1) + '日：' + battle.place + '一战得手，然魏军主力未入彀中')
      return
    }
    state.flags.ambushSuccess = 1
    state.vars.ambushTick = state.tick
    say(state, narrative, 'border', battle.place, 'guiling.ambush_win', { place: battle.place }, 'high', 0, true)
    state.log.push('第' + (state.tick + 1) + '日：桂陵道伏击得手，魏军回师之众大溃')
    const wei = living(state, 'wei-pangjuan')
    if (!wei) {
      state.flags.weiArmyBroken = 1
      return
    }
    // 行军纵队被拦腰截断：辎重尽弃，人马自相践踏。这一击才是「大破梁军」的本体。
    damageArmy(wei, 0.2, state)
    wei.morale = clamp(wei.morale - 14, 5, 100)
    wei.fatigue = clamp(wei.fatigue + 8, 0, 100)
    if (wei.troops <= wei.initialTroops * 0.68) {
      state.flags.weiArmyBroken = 1
      say(state, narrative, 'court', '大梁', 'politics.wei_broken', {}, 'mid', 1, true)
      state.log.push('第' + (state.tick + 1) + '日：庞涓部溃散，魏军主力不复成军')
      setOrder(state, wei, 'retreat', DALIANG)
    } else {
      setOrder(state, wei, 'march', DALIANG)
    }
  },

  onCityCaptured(state, campaign, city: OpsCityState, by: string, narrative): void {
    void campaign
    if (city.id === DALIANG && by === QI) {
      state.flags.daliangTaken = 1
      say(state, narrative, 'court', '大梁', 'politics.wei_broken', {}, 'mid', 0, true)
      state.log.push('第' + (state.tick + 1) + '日：齐军入大梁，魏国震动')
    }
    if (city.id === HANDAN) {
      state.flags.zhaofallen = by === 'wei' ? 1 : 0
      say(state, narrative, 'envoy', '邯郸', 'politics.zhao', {}, 'mid', 1, true)
      state.log.push('第' + (state.tick + 1) + '日：邯郸易手，归' + (by === 'wei' ? '魏' : '赵'))
    }
  },

  /**
   * 伏击加成：只在「伏击战 + 路线对得上 + 开打头两天」生效。
   * 桂陵道的山道把魏军的行军纵队拉长，车骑展不开，齐军又是预设阵地；
   * 前两天给齐军 1.95 倍、魏军 0.6 倍，第三天起回落到常规值——
   * 伏击的窗口很短，这也是为什么 n6 选错伏击点就收不到战果。
   */
  powerMod(state, campaign, armyId, side): number {
    void campaign
    void side
    const battle = state.battles.find(b => b.attackerIds.includes(armyId) || b.defenderIds.includes(armyId))
    if (!battle || !battle.ambush) return 1
    const a = state.armies[armyId]
    if (!a || a.removed) return 1
    const route = state.vars.returnRoute ?? 1
    const matched = (battle.city === GUILING && route === 1) || (battle.city === PUYANG && route === 2)
    const early = (battle.days ?? 0) < 2
    const hiddenBonus = state.flags.hiddenMarch === 1 ? 0.05 : 0
    if (a.faction === QI) {
      // 伏击窗口过后，齐军仍据山口、魏军夺路而走：优势衰减但不消失
      if (!early) return matched ? 1.3 : 1.08
      return matched ? 1.95 + hiddenBonus : 1.25
    }
    if (a.faction === WEI) {
      if (!early) return matched ? 0.88 : 0.96
      return matched ? 0.6 : 0.85
    }
    return 1
  },

  checkEnd(state, campaign): void {
    if (state.over) return
    const qiAlive = armiesOf(state, QI).filter(a => a.troops > 400)
    if (state.flags.daliangTaken === 1) { end(state, 'daliang'); return }
    if (state.flags.peace === 1 && has(state, 'n7')) { end(state, 'peace'); return }
    if (has(state, 'n7') && (state.flags.weiArmyBroken === 1 || state.flags.weiHome === 1)) {
      if (state.flags.ambushSuccess === 1 && state.flags.zhaofallen !== 1) end(state, 'grand')
      else if (state.flags.ambushSuccess === 1) end(state, 'bitter')
      else if (state.flags.weiArmyBroken === 1) end(state, 'bitter')
      else if (state.flags.zhaofallen === 1) end(state, 'bitter')
      else end(state, 'relief')
      return
    }
    if (state.flags.takeCities === 1 && has(state, 'n7')) { end(state, 'conquest'); return }
    if (qiAlive.length === 0) { end(state, 'rout'); return }
    if (state.flags.abandon === 1 && state.tick >= 20) { end(state, 'abandon'); return }
    if (has(state, 'n7') && state.flags.zhaofallen === 1) { end(state, 'bitter'); return }
    if (state.tick >= MAX_TICKS) end(state, state.flags.zhaofallen === 1 ? 'stalemate' : 'long')
  },

  score(state, campaign): OpsScore {
    const zhao = state.cities[HANDAN]
    const zhaoSaved = !!zhao && zhao.owner === 'zhao'
    const qiLost = state.casualties[QI] ?? 0
    const weiLost = state.casualties[WEI] ?? 0
    const qiInitial = campaign.armies
      .filter(a => a.faction === QI)
      .reduce((sum, a) => sum + a.troops, 0) || 1
    // 魏方初始兵力 = 野战军 + 各城守备（守备被打掉同样计入战果，所以放在分母里）
    const weiArmyInitial = campaign.armies.filter(a => a.faction === WEI).reduce((sum, a) => sum + a.troops, 0)
    const weiGarrisonInitial = campaign.cities.filter(c => c.owner === WEI).reduce((sum, c) => sum + c.garrison, 0)
    const weiInitial = Math.max(1, weiArmyInitial + weiGarrisonInitial)
    const qiLossRatio = Math.min(0.75, qiLost / qiInitial)
    const weiLossRatio = Math.min(1, weiLost / weiInitial)
    const returned = state.flags.pangjuanReturning === 1 || state.flags.weiHome === 1 || state.flags.weiArmyBroken === 1
    const weiBroken = state.flags.weiArmyBroken === 1
    const objective = Math.min(1,
      (zhaoSaved ? 0.5 : 0)
      + (returned ? 0.15 : 0)
      + (state.flags.ambushSuccess === 1 ? 0.2 : 0)
      + (weiBroken ? 0.15 : 0))
    // 城邑与赵国存亡：邯郸得全占六成，取城占四成
    const cities = Math.min(1, state.citiesTaken.length / 2)
    const zhaoScore = (zhaoSaved ? 0.6 : 0.15) + cities * 0.4
    // 外交与史实呼应：楚秦出兵牵制各半分，伏击/佯动/轻车西驰各占一段
    const diplomacy = ((state.vars.chuCommitTick ?? 0) > 0 ? 0.5 : 0) + ((state.vars.qinCommitTick ?? 0) > 0 ? 0.5 : 0)
    const echo = (state.flags.ambushSuccess === 1 ? 0.5 : 0)
      + (state.flags.feintSuccess === 1 ? 0.25 : 0)
      + (state.flags.qingcheWest === 1 ? 0.25 : 0)
    const parts: ScorePart[] = [
      { key: 'objective', label: '战略目标', value: round(objective * 30), max: 30, note: zhaoSaved ? '邯郸未失' + (returned ? '，魏军回师' : '') : '邯郸已失' },
      { key: 'weiLoss', label: '魏军折损', value: round(Math.min(1, weiLossRatio / 0.4) * 20), max: 20, note: '约折损 ' + (weiLost / 10000).toFixed(1) + ' 万' },
      { key: 'qiPreserve', label: '齐军保存', value: round((1 - Math.min(1, qiLossRatio / 0.35)) * 15), max: 15, note: qiLossRatio < 0.12 ? '主力尚全' : qiLossRatio < 0.25 ? '有所折损' : '折损较重' },
      { key: 'zhaoCities', label: '赵都与城邑', value: round(zhaoScore * 15), max: 15, note: (zhaoSaved ? '邯郸保全' : '邯郸陷落') + '；取城 ' + state.citiesTaken.length + ' 座' },
      { key: 'diplomacyEcho', label: '外交与史实呼应', value: round((diplomacy * 0.5 + echo * 0.5) * 10), max: 10, note: (diplomacy > 0 ? '楚秦牵制；' : '列国未动；') + '佯动 · 轻车 · 桂陵之谋' },
      { key: 'logistics', label: '后勤与时间', value: round((state.tick < 70 ? 0.75 : state.tick < 85 ? 0.6 : 0.45) * 10), max: 10, note: '历 ' + state.tick + ' 日' },
    ]
    const raw = parts.reduce((sum, part) => sum + part.value, 0)
    const total = Math.min(100, Math.round(raw * campaign.difficulty[state.difficulty].scoreFactor))
    const grade: OpsScore['grade'] = total >= 75 ? 'S' : total >= 66 ? 'A' : total >= 54 ? 'B' : total >= 40 ? 'C' : 'D'
    const ending = endings[state.endingId ?? 'stalemate'] ?? endings.stalemate!
    return {
      grade, total, parts,
      endingId: state.endingId ?? 'stalemate',
      endingTitle: ending.title,
      endingText: ending.text,
      deviation: deviationOf(state, zhaoSaved),
      highlights: [
        { label: '桂陵伏击', value: state.flags.ambushSuccess === 1 ? '得手' : state.flags.ambushMiss === 1 ? '落空' : '未设' },
        { label: '魏军回师', value: state.flags.weiArmyBroken === 1 ? '溃散' : state.flags.weiHome === 1 ? '入大梁' : state.flags.pangjuanReturning === 1 ? '回师中' : state.flags.weiOrderedReturn === 1 ? '已受令' : '未动' },
        { label: '邯郸', value: zhaoSaved ? '保全' : '已失' },
        { label: '历时', value: state.tick + ' 日' },
      ],
      lines: dedupe(state.log).slice(-10),
    }
  },

  hud(state, campaign): { pressureText: string; objectiveText: string; stageText: string } {
    const pressure = state.vars.weiPressure ?? 0
    const pressureText = state.flags.weiArmyBroken === 1 ? '魏军主力溃散'
      : state.flags.weiHome === 1 ? '魏军已入大梁'
        : state.flags.weiOrderedReturn === 1 ? '魏廷促战 ' + Math.round(pressure)
          : pressure >= 30 ? '大梁震动 ' + Math.round(pressure) : '魏军围邯郸'
    const objectiveText = state.flags.ambushSuccess === 1 ? '桂陵得手，邯郸未失'
      : state.flags.ambushMiss === 1 ? '伏击落空，须另寻战机'
        : state.flags.zhaofallen === 1 ? '邯郸已失，宜重创魏军' : '邯郸在我'
    const stage = state.tick < 9 ? '出兵方略'
      : state.tick < 18 ? '平陵示弱 · 轻车西驰'
        : state.tick < 26 ? '大梁震动 · 促其回师'
          : state.tick < 34 ? '回师与伏击' : '战后处置'
    void campaign
    return { pressureText, objectiveText, stageText: stage }
  },
}

const endings: Record<string, { title: string; text: string }> = {
  grand: { title: '桂陵大捷', text: '魏军回师途中于桂陵道遭伏，主力大溃，邯郸之围遂解。齐国威震诸侯——这一局比史书更完满：史书里邯郸已陷，而你抢在了城破之前。' },
  bitter: { title: '惨胜', text: '邯郸已失，你以魏军主力为代价扳回一局。赵国元气大伤，齐国赢得的是时间与威名——这也是史书里那半个结局。' },
  relief: { title: '解围', text: '魏军回师，邯郸得全。伏击未成，追击未果，但"攻其所必救"的目的已经达到。' },
  daliang: { title: '大梁城下', text: '齐军攻破大梁，魏国震动。结局出乎史册，却合乎兵理——只是回师之军尚未真正被消灭。' },
  conquest: { title: '乘胜取城', text: '战后齐军席卷魏东，平陵、襄陵相继易手。战果之外，你选择了扩张。' },
  rout: { title: '齐军大溃', text: '主力溃散，辎重尽失。围魏救赵成了纸上谈兵。' },
  abandon: { title: '坐视邯郸', text: '齐国按兵不动。邯郸陷落，魏国坐大，天下侧目。' },
  peace: { title: '议和', text: '兵锋未交，使节先行。齐国保全了实力，也错过了重创魏国的机会。' },
  long: { title: '相持', text: '两军相持，胜负未决。战役在漫长的消耗中淡出史册。' },
  stalemate: { title: '未竟', text: '邯郸陷落，魏军未受重创。这一局，齐国更像一个旁观者。' },
}

function deviationOf(state: OpsState, zhaoSaved: boolean): string {
  if (state.flags.ambushSuccess === 1 && zhaoSaved) return '高度贴近史实：示弱诱敌、轻车西驰、桂陵设伏，邯郸得全'
  if (state.flags.ambushSuccess === 1) return '战术贴近史实，结局比史实更烈：邯郸已失，魏军主力仍遭伏击'
  if (state.flags.feintSuccess === 1) return '延续了"示弱骄敌"的思路，但没能收到桂陵伏击之功'
  if (state.flags.zhaofallen === 1) return '邯郸先陷，与史实时序相近，而战果不同'
  return '另辟蹊径，与史实走法差异较大'
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
function dedupe(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) if (out[out.length - 1] !== line) out.push(line)
  return out
}
function end(state: OpsState, id: string): void {
  state.over = true
  state.endingId = id
}

export default rules
export { rules as guilingRules }
