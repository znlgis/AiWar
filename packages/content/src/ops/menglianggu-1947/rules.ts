import type {
  OpsNarrative, OpsRules, OpsScore, OpsState, OpsArmyState, OpsTask, ScorePart, SourceId,
} from '@aiwar/sim'
import { armiesOf, addReport, shortestRoute, clamp, damageArmy, recordCity } from '@aiwar/sim'
import { MENGLIANGGU_CORPUS } from './corpus.js'

// ---------------- 通用小工具 ----------------
const PLA = 'pla'
const KMT = 'kmt'
const TARGET = 'kmt-74'
const PEAK = 'menglianggu'

function army(state: OpsState, id: string): OpsArmyState | undefined { return state.armies[id] }
function dist(state: OpsState, a: string, b: string): number { return shortestRoute(state.roads, a, b).length }
function playerTroops(state: OpsState): number {
  return armiesOf(state, state.playerFaction).reduce((s, a) => s + a.troops, 0)
}
function targetArmy(state: OpsState): OpsArmyState | undefined { return army(state, TARGET) }
function targetAlive(state: OpsState): boolean {
  const t = targetArmy(state)
  return !!t && !t.removed
}
function atCity(state: OpsState, id: string, city: string): boolean {
  const a = army(state, id)
  return !!a && !a.removed && a.pos.kind === 'city' && a.pos.city === city
}
function moveToward(state: OpsState, a: OpsArmyState, target: string, task: OpsTask = 'march'): void {
  // 已经在目标城就不重复下军令：避免把「抵达后驻守」冲成「原地行军」
  if (task === 'march' && a.pos.kind === 'city' && a.pos.city === target) return
  a.order = { task, target, sinceTick: state.tick, arrived: false, waitTicks: 0 }
  a.route = []
}
function orderTo(state: OpsState, ids: readonly string[], target: string, task: OpsTask = 'march'): void {
  for (const id of ids) {
    const a = army(state, id)
    if (a && !a.removed) moveToward(state, a, target, task)
  }
}
function holdAll(state: OpsState): void {
  for (const a of armiesOf(state, state.playerFaction)) {
    if (a.removed) continue
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.to
    moveToward(state, a, here, 'hold')
  }
}
function moraleOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = army(state, id)
    if (a && !a.removed) a.morale = clamp(a.morale + delta, 5, 100)
  }
}
function fatigueOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = army(state, id)
    if (a && !a.removed) a.fatigue = clamp(a.fatigue + delta, 0, 100)
  }
}
function bump(state: OpsState, key: string, delta: number): void {
  state.vars[key] = clamp((state.vars[key] ?? 0) + delta, -999, 999)
}
function own(state: OpsState, city: string, faction: string): boolean {
  return state.cities[city]?.owner === faction
}
function playerEnters(state: OpsState, city: string): void {
  const c = state.cities[city]
  if (!c || c.owner === PLA) return
  const from = c.owner
  c.owner = PLA
  c.garrison = Math.max(c.garrison, 600)
  c.grain = Math.max(c.grain, 4)
  if (c.kind !== 'road') {
    recordCity(state, { city: c.id, name: c.name, tick: state.tick + 1, from, to: PLA, cause: 'assault' })
  }
  state.citiesTaken.push(c.id)
}

// ---------------- 语料 ----------------
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '')
}
/**
 * 取一条战报正文：先问 narrator（packs.ts 已把本役语料与 BASE 合并成一个池），
 * 取不到再用本役语料兜底。兜底的理由与淝水一致：单测会自己 makeOpsNarrator() 直接调规则，
 * 那时池子里没有 menglianggu.* 这类 key，不兜一层就会静默返回空串。
 */
function sayLine(state: OpsState, narrative: OpsNarrative, kind: string, params: Record<string, string> = {}): string {
  const salt = state.narrativeSalt++
  const fromNarrator = narrative.line(kind, params, salt)
  if (fromNarrator) return fromNarrator
  const pool = MENGLIANGGU_CORPUS[kind]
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
function end(state: OpsState, id: string): void { state.over = true; state.endingId = id }

// 方案第 3.5 节：合围、援军、缺水、垛庄四个变量是本役的四根轴。
// 这里再加两个只用于结算与叙事的变量：mainPush（主攻是否压上）、reliefArrived（援军是否解围）。
function reliefClock(state: OpsState): number { return state.vars.reliefClock ?? 0 }

const rules: OpsRules = {
  id: 'menglianggu-1947',

  opening(state, campaign, narrative): void {
    state.vars.encircle = 0
    state.vars.reliefClock = 8
    state.vars.mengliangguWater = 0
    state.vars.zhuang = 0
    state.vars.annihilated = 0
    say(state, narrative, 'court', '坦埠', 'opening.situation', {}, 'high', 0, true)
    say(state, narrative, 'scout', '孟良崮', 'intel.sighting', { place: '孟良崮', band: '三至八万' }, 'mid', 1, true)
    say(state, narrative, 'note', '坦埠', 'menglianggu.muster', {}, 'high', 0, false)
    addReport(state, 'envoy', '坦埠', '前指通报：敌以重兵密集推进，各部不得与其硬顶，应寻其一路突出者割裂而围歼之。', 'high', 0, false)
    addReport(state, 'court', '临沂', '外围侦察：临沂、天马山方向的敌军已开始调动，似有向孟良崮方向靠拢的迹象。', 'mid', 1, false)
    void campaign
  },

  triggerNode(state, campaign): string | null {
    const has = (id: string) => state.resolvedNodes.includes(id)
    const day = state.tick
    if (!has('d1') && day >= 3) return 'd1'
    if (!has('d2') && has('d1') && day >= 6) return 'd2'
    if (!has('d3') && has('d2') && (day >= 10 || own(state, 'duozhuang', PLA))) return 'd3'
    if (!has('d4') && has('d3') && (day >= 16 || (state.vars.encircle ?? 0) >= 40)) return 'd4'
    if (!has('d5') && has('d4') && (day >= 22 || (state.vars.mengliangguWater ?? 0) >= 55)) return 'd5'
    if (!has('d6') && has('d5') && (day >= 30 || reliefClock(state) >= 70)) return 'd6'
    // d7 是真·战后节点：74 师解决之后才谈走或留；打不下去也要有个收场，兜底第 26 日。
    if (!has('d7') && has('d6') && (state.vars.annihilated === 1 || day >= 26)) return 'd7'
    void campaign
    return null
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    const t = targetArmy(state)
    const alive = targetAlive(state)
    switch (nodeId) {
      // d1 战役决心：五个纵队收口的快慢，决定后面能不能在援军到位前解决。
      case 'd1': {
        state.flags.d1 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          state.vars.fiveColumns = 1
          orderTo(state, ['pla-1', 'pla-4'], 'tanbu')
          orderTo(state, ['pla-6'], 'jiehu')
          orderTo(state, ['pla-8'], 'mengyin')
          orderTo(state, ['pla-9', 'pla-spec'], 'yishui')
          orderTo(state, ['pla-local'], 'jiehu')
          orderTo(state, ['pla-reserve'], 'tanbu')
          moraleOf(state, ['pla-1', 'pla-4', 'pla-6', 'pla-8', 'pla-9'], 2)
          fatigueOf(state, ['pla-6', 'pla-8'], 2)
          say(state, narrative, 'court', '坦埠', 'menglianggu.muster', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.strikeWeak = 1
          orderTo(state, ['pla-1', 'pla-4', 'pla-8'], 'tianmashan', 'assault')
          orderTo(state, ['pla-6'], 'jiehu')
          moraleOf(state, ['pla-1', 'pla-4'], 1)
          bump(state, 'reliefClock', 6)
          if (t && !t.removed) t.morale = clamp(t.morale + 2, 5, 100)
          say(state, narrative, 'border', '天马山', 'menglianggu.relief_push', {}, 'mid', 0, true)
        } else if (optionId === 'opt3') {
          state.vars.splitBlock = 1
          orderTo(state, ['pla-8'], 'jiehu')
          orderTo(state, ['pla-6'], 'feixian')
          orderTo(state, ['pla-local'], 'jiehu')
          bump(state, 'reliefClock', -5)
          fatigueOf(state, ['pla-8', 'pla-6'], 2)
          say(state, narrative, 'court', '界湖', 'menglianggu.block', {}, 'mid', 1, true)
        } else {
          state.vars.bait = 1
          orderTo(state, ['pla-1', 'pla-4'], 'tanbu', 'hold')
          orderTo(state, ['pla-8'], 'mengyin', 'hold')
          orderTo(state, ['pla-9', 'pla-spec'], 'yishui', 'hold')
          if (t && !t.removed) t.morale = clamp(t.morale + 3, 5, 100)
          state.cities.tanbu.grain = Math.max(2, state.cities.tanbu.grain - 3)
          bump(state, 'reliefClock', 4)
          say(state, narrative, 'scout', '坦埠', 'politics.feint', { place: '坦埠' }, 'mid', 1, true)
        }
        break
      }
      // d2 断退路：垛庄一断，74 师就只能上崮。
      case 'd2': {
        state.flags.d2 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          state.vars.zhuangTarget = 1
          orderTo(state, ['pla-6'], 'duozhuang', 'assault')
          fatigueOf(state, ['pla-6'], 3)
          bump(state, 'encircle', 10)
          say(state, narrative, 'border', '垛庄', 'menglianggu.seal', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.sealFirst = 1
          orderTo(state, ['pla-1', 'pla-4'], 'menglianggu')
          orderTo(state, ['pla-9'], 'hama')
          if (t && !t.removed) t.morale = clamp(t.morale + 2, 5, 100)
          bump(state, 'reliefClock', -3)
          say(state, narrative, 'court', '孟良崮', 'menglianggu.compress', {}, 'mid', 1, true)
        } else if (optionId === 'opt3') {
          state.vars.leaveGap = 1
          if (t && !t.removed) t.morale = clamp(t.morale + 2, 5, 100)
          state.cities.duozhuang.garrison = Math.max(600, state.cities.duozhuang.garrison - 800)
          say(state, narrative, 'scout', '垛庄', 'menglianggu.breakout', {}, 'low', 1, true)
        } else {
          state.vars.raidRear = 1
          orderTo(state, ['pla-local'], 'duozhuang', 'feint')
          state.cities.duozhuang.garrison = Math.max(600, state.cities.duozhuang.garrison - 500)
          state.cities.duozhuang.grain = Math.max(0, state.cities.duozhuang.grain - 2)
          fatigueOf(state, ['pla-local'], 3)
          say(state, narrative, 'deserter', '垛庄', 'menglianggu.block', {}, 'low', 1, false)
        }
        break
      }
      // d3 主攻方向：仰攻的伤亡，是这一仗最硬的账。
      case 'd3': {
        state.flags.d3 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          // 史实路线先收外侧要点、把队伍并在一处，再一起往崮上压：
          // 主力若分几天零散上山，先到的部队会先被守军按住了打，合围反而不成。
          state.vars.mainPush = 1
          orderTo(state, ['pla-1', 'pla-4', 'pla-9', 'pla-spec'], 'hama')
          orderTo(state, ['pla-8'], 'hama', 'assault')
          moraleOf(state, ['pla-1', 'pla-4', 'pla-9'], 2)
          fatigueOf(state, ['pla-1', 'pla-4', 'pla-8'], 3)
          say(state, narrative, 'court', '孟良崮', 'menglianggu.compress', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.firstTianma = 1
          orderTo(state, ['pla-1', 'pla-8'], 'tianmashan', 'assault')
          orderTo(state, ['pla-4', 'pla-9'], 'menglianggu')
          if (t && !t.removed) t.morale = clamp(t.morale + 2, 5, 100)
          fatigueOf(state, ['pla-1', 'pla-8'], 4)
          say(state, narrative, 'border', '天马山', 'menglianggu.relief_push', {}, 'mid', 1, true)
        } else if (optionId === 'opt3') {
          state.vars.nightRaid = 1
          orderTo(state, ['pla-1', 'pla-4'], 'menglianggu')
          orderTo(state, ['pla-9'], 'hama', 'assault')
          fatigueOf(state, ['pla-1', 'pla-4'], 6)
          moraleOf(state, ['pla-1', 'pla-4'], 4)
          if (t && !t.removed) t.morale = clamp(t.morale - 4, 5, 100)
          say(state, narrative, 'scout', '孟良崮', 'battle.ambush_start', { place: '孟良崮' }, 'mid', 1, true)
        } else {
          state.vars.artilleryPrep = 1
          orderTo(state, ['pla-1', 'pla-4'], 'menglianggu')
          state.cities.menglianggu.garrison = Math.max(1200, state.cities.menglianggu.garrison - 1200)
          fatigueOf(state, ['pla-spec'], 2)
          moraleOf(state, ['pla-spec'], 1)
          say(state, narrative, 'border', '孟良崮', 'menglianggu.compress', {}, 'mid', 0, true)
        }
        break
      }
      // d4 阻援：兵力只有一副牌，分出去就收不回来。
      case 'd4': {
        state.flags.d4 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          state.vars.blocking = 1
          bump(state, 'reliefClock', -15)
          const first = army(state, 'pla-1')
          if (first && !first.removed) first.troops = Math.max(20000, first.troops - 3000)
          orderTo(state, ['pla-local'], 'jiehu', 'hold')
          moraleOf(state, ['pla-local'], 2)
          say(state, narrative, 'court', '界湖', 'menglianggu.block', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.noBlock = 1
          bump(state, 'reliefClock', 20)
          if (t && !t.removed) t.morale = clamp(t.morale + 1, 5, 100)
          fatigueOf(state, ['pla-1', 'pla-4', 'pla-9'], 2)
          say(state, narrative, 'scout', '临沂', 'menglianggu.relief_push', {}, 'mid', 0, true)
        } else if (optionId === 'opt3') {
          state.vars.strikeRelief = 1
          bump(state, 'reliefClock', -22)
          orderTo(state, ['pla-9', 'pla-spec'], 'tianmashan', 'assault')
          orderTo(state, ['pla-1', 'pla-4'], 'menglianggu')
          fatigueOf(state, ['pla-9', 'pla-spec'], 4)
          say(state, narrative, 'border', '天马山', 'menglianggu.block', {}, 'mid', 1, true)
        } else {
          state.vars.turnLinyi = 1
          bump(state, 'reliefClock', 8)
          orderTo(state, ['pla-1', 'pla-4'], 'duozhuang')
          orderTo(state, ['pla-9'], 'linyi')
          moraleOf(state, ['pla-1', 'pla-4'], -2)
          say(state, narrative, 'court', '临沂', 'menglianggu.court', {}, 'mid', 1, true)
        }
        break
      }
      // d5 山上断水断粮：压缩、围困、攻心、放口子，四种代价。
      case 'd5': {
        state.flags.d5 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          // 八纵继续攻蛤蟆崮：崮下的这个点不拿下来，合围就永远差一个口子。
          state.vars.compress = 1
          orderTo(state, ['pla-1', 'pla-4', 'pla-9', 'pla-spec'], 'hama', 'hold')
          orderTo(state, ['pla-8'], 'hama', 'assault')
          orderTo(state, ['pla-6'], 'duozhuang', 'hold')
          bump(state, 'mengliangguWater', 8)
          if (t && !t.removed) t.morale = clamp(t.morale - 3, 5, 100)
          fatigueOf(state, ['pla-9', 'pla-spec'], 2)
          say(state, narrative, 'border', '孟良崮', 'menglianggu.compress', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.holdSiege = 1
          moraleOf(state, ['pla-1', 'pla-4', 'pla-9'], 2)
          if (t && !t.removed) t.morale = clamp(t.morale + 2, 5, 100)
          bump(state, 'reliefClock', 8)
          say(state, narrative, 'court', '孟良崮', 'menglianggu.relief_push', {}, 'low', 1, true)
        } else if (optionId === 'opt3') {
          state.vars.voiceWar = 1
          if (t && !t.removed) {
            t.morale = clamp(t.morale - 5, 5, 100)
            damageArmy(t, 0.01, state)
          }
          bump(state, 'reliefClock', 5)
          orderTo(state, ['pla-local'], 'jiehu', 'hold')
          say(state, narrative, 'envoy', '孟良崮', 'menglianggu.water', {}, 'mid', 1, true)
        } else {
          state.vars.gapTactic = 1
          state.vars.breakoutGate = 1
          if (t && !t.removed) t.morale = clamp(t.morale + 3, 5, 100)
          bump(state, 'reliefClock', 4)
          say(state, narrative, 'scout', '垛庄', 'menglianggu.breakout', {}, 'low', 1, true)
        }
        break
      }
      // d6 援军逼近：这一拳打不打、怎么打。
      case 'd6': {
        state.flags.d6 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          // 总攻是同时压上：四路从蛤蟆崮一线一起动，一天之内都到崮下，
          // 免得先到的部队在半山被守军一个个按住。
          state.vars.finalPush = 1
          orderTo(state, ['pla-1', 'pla-4', 'pla-8', 'pla-9', 'pla-spec'], 'menglianggu', 'assault')
          orderTo(state, ['pla-6'], 'duozhuang', 'hold')
          orderTo(state, ['pla-local'], 'jiehu', 'hold')
          orderTo(state, ['pla-reserve'], 'tanbu')
          moraleOf(state, ['pla-1', 'pla-4', 'pla-8', 'pla-9', 'pla-spec'], 3)
          fatigueOf(state, ['pla-1', 'pla-4', 'pla-8', 'pla-9'], 2)
          say(state, narrative, 'court', '孟良崮', 'menglianggu.total', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.withdraw = 1
          orderTo(state, ['pla-1', 'pla-4', 'pla-9'], 'tanbu', 'retreat')
          orderTo(state, ['pla-8'], 'mengyin', 'retreat')
          orderTo(state, ['pla-6'], 'jiehu', 'retreat')
          moraleOf(state, ['pla-1', 'pla-4', 'pla-9'], -4)
          bump(state, 'reliefClock', 10)
          say(state, narrative, 'court', '坦埠', 'menglianggu.court', {}, 'mid', 1, true)
        } else if (optionId === 'opt3') {
          state.vars.splitRelief = 1
          orderTo(state, ['pla-1', 'pla-8'], 'tianmashan', 'assault')
          orderTo(state, ['pla-4', 'pla-9', 'pla-spec'], 'menglianggu')
          bump(state, 'reliefClock', -18)
          fatigueOf(state, ['pla-1', 'pla-8'], 3)
          say(state, narrative, 'border', '天马山', 'menglianggu.block', {}, 'mid', 0, true)
        } else {
          state.vars.tighten = 1
          if (t && !t.removed) {
            damageArmy(t, 0.025, state)
            t.morale = clamp(t.morale - 4, 5, 100)
          }
          bump(state, 'reliefClock', 6)
          orderTo(state, ['pla-1', 'pla-4', 'pla-9'], 'menglianggu')
          say(state, narrative, 'scout', '孟良崮', 'menglianggu.water', {}, 'mid', 1, true)
        }
        break
      }
      // d7 战后：走还是留。
      case 'd7': {
        state.flags.d7 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : optionId === 'opt3' ? 3 : 4
        if (optionId === 'opt1') {
          state.vars.transfer = 1
          // 74 师已解决才谈转移；没解决就还压在原处，不能把口袋自己先松了。
          if (!t || t.removed) {
            orderTo(state, ['pla-1', 'pla-4', 'pla-6'], 'tanbu', 'hold')
            orderTo(state, ['pla-8', 'pla-9', 'pla-spec'], 'mengyin', 'hold')
            fatigueOf(state, ['pla-1', 'pla-4', 'pla-6'], -4)
          } else {
            holdAll(state)
            orderTo(state, ['pla-reserve'], 'tanbu')
          }
          moraleOf(state, ['pla-1', 'pla-4', 'pla-6'], 2)
          say(state, narrative, 'court', '坦埠', 'menglianggu.aftermath', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.expand = 1
          orderTo(state, ['pla-1', 'pla-4'], 'linyi')
          orderTo(state, ['pla-9', 'pla-spec'], 'juxian')
          bump(state, 'reliefClock', 5)
          fatigueOf(state, ['pla-1', 'pla-4', 'pla-9'], 4)
          say(state, narrative, 'border', '临沂', 'menglianggu.relief_push', {}, 'mid', 1, true)
        } else if (optionId === 'opt3') {
          state.vars.south = 1
          orderTo(state, ['pla-6', 'pla-8'], 'feixian')
          orderTo(state, ['pla-1'], 'duozhuang', 'hold')
          moraleOf(state, ['pla-6', 'pla-8'], 1)
          say(state, narrative, 'court', '费县', 'menglianggu.aftermath', {}, 'mid', 1, true)
        } else {
          state.vars.collect = 1
          moraleOf(state, ['pla-1', 'pla-4', 'pla-9'], 1)
          state.cities.menglianggu.grain = Math.max(2, state.cities.menglianggu.grain)
          bump(state, 'reliefClock', -4)
          say(state, narrative, 'note', '孟良崮', 'menglianggu.aftermath', {}, 'mid', 1, true)
        }
        break
      }
      default:
        break
    }
    void campaign
  },

  aiTick(state, campaign, narrative): void {
    const t = targetArmy(state)
    const alive = !!t && !t.removed
    // 74 师据崮而守：史实线上它没有走成，只能往崮顶收。
    // 但 d2 的「围三缺一」与 d5 的「放开一条口子」给了它一条退路，第 12 日以后它会试着走。
    if (t && !t.removed && state.vars.breakout !== 1) {
      const gate = state.vars.breakoutGate === 1 || state.vars.leaveGap === 1
      // 六纵先占垛庄时，这条退路是断的；只有垛庄还在敌方手里，突围才走得成。
      const gapOpen = state.cities.duozhuang.owner === KMT
      if (gate && gapOpen && state.tick >= 12 && reliefClock(state) < 60 && t.pos.kind === 'city' && t.pos.city === PEAK) {
        moveToward(state, t, 'duozhuang', 'retreat')
        if (state.tick % 4 === 0) say(state, narrative, 'scout', '垛庄', 'menglianggu.breakout', {}, 'mid', 0, true)
      }
    }
    // 援军：史实线上被阻援部队顶在天马山—界湖以东，只做试探性前推。
    const push = reliefClock(state)
    if (state.vars.reliefArrived === 1) {
      const r25 = army(state, 'kmt-25')
      if (r25 && !r25.removed) {
        const here = r25.pos.kind === 'city' ? r25.pos.city : r25.pos.to
        if (here !== PEAK) moveToward(state, r25, PEAK)
      }
    } else if (state.tick >= 8 && state.tick <= 40 && push >= 45 && state.tick % 3 === 0) {
      const r25 = army(state, 'kmt-25')
      if (r25 && !r25.removed && r25.pos.kind === 'city' && r25.pos.city === 'tianmashan') {
        if (state.tick % 6 === 0) say(state, narrative, 'border', '天马山', 'menglianggu.relief_push', {}, 'mid', 1, false)
      }
      const r11 = army(state, 'kmt-11')
      if (r11 && !r11.removed && r11.pos.kind === 'city' && r11.pos.city === 'linyi' && push >= 70) {
        moveToward(state, r11, 'juxian')
      }
    }
    // 敌方后队整补后向前挪一站：纯叙事，不改兵力对比
    if (state.tick === 11 || state.tick === 17) {
      const r7 = army(state, 'kmt-7')
      if (r7 && !r7.removed && r7.pos.kind === 'city' && r7.pos.city === 'linyi') moveToward(state, r7, 'juxian')
    }
    void campaign
  },

  /**
   * 四个持续性事件，每次进入下一日结算，条件满足即发生一次：
   * 1. 缺水：第 3 日起 74 师战力与兵力逐日下滑（崮上无水，这是史实里最要命的一条）；
   * 2. 合围度：五个纵队到位的数量与垛庄、蛤蟆崮的归属，合成 0—100 的合围进度；
   * 3. 援军时钟：越往后越紧，阻援的兵抽出去就补不回，时钟到顶援军就压到崮下；
   * 4. 阻援消耗：顶在一线的部队每天掉人，这是分兵的明账。
   */
  onTick(state, campaign, narrative): void {
    const t = targetArmy(state)
    const alive = !!t && !t.removed
    // 1. 缺水断粮
    if (t && !t.removed) {
      state.vars.mengliangguWater = clamp((state.vars.mengliangguWater ?? 0) + (state.tick >= 3 ? 4 : 0), 0, 100)
      const water = state.vars.mengliangguWater
      if (water >= 40) {
        t.foodDays = Math.max(0, t.foodDays - 1.5)
        t.morale = clamp(t.morale - 0.4, 5, 100)
        damageArmy(t, 0.002, state)
        if (water >= 70) damageArmy(t, 0.003, state)
        if (state.tick % 5 === 0) say(state, narrative, 'note', '孟良崮', 'menglianggu.water', {}, 'mid', 0, false)
      }
    }
    // 2. 合围度
    let enc = 0
    for (const a of armiesOf(state, PLA)) {
      if (a.pos.kind === 'city' && a.pos.city === PEAK) enc += 20
    }
    if (own(state, 'duozhuang', PLA)) enc += 15
    if (own(state, 'hama', PLA)) enc += 15
    const before = state.vars.encircle ?? 0
    state.vars.encircle = clamp(enc, 0, 100)
    if (before < 60 && state.vars.encircle >= 60) {
      say(state, narrative, 'scout', '孟良崮', 'politics.ring', { place: '孟良崮' }, 'high', 0, true)
      if (t && !t.removed) t.morale = clamp(t.morale - 3, 5, 100)
    }
    if (before < 100 && state.vars.encircle >= 100 && t && !t.removed) {
      t.morale = clamp(t.morale - 5, 5, 100)
      say(state, narrative, 'border', '孟良崮', 'menglianggu.seal', {}, 'high', 0, true)
    }
    // 3. 垛庄：退路断，士气掉一截
    if (own(state, 'duozhuang', PLA) && state.vars.zhuang !== 1) {
      state.vars.zhuang = 1
      if (t && !t.removed) t.morale = clamp(t.morale - 10, 5, 100)
      state.vars.reliefClock = clamp(reliefClock(state) - 5, 0, 140)
      say(state, narrative, 'deserter', '垛庄', 'menglianggu.zhuang', {}, 'high', 0, true)
    }
    // 4. 援军时钟
    let rate = 2.4
    if (t && !t.removed && t.troops < t.initialTroops * 0.78) rate += 1.2
    if ((state.vars.encircle ?? 0) >= 60) rate += 1.2
    if (state.vars.blocking === 1) rate -= 2.6
    if (state.vars.noBlock === 1) rate += 2.0
    if (state.difficulty === 'hard') rate += 0.4
    else if (state.difficulty === 'hell') rate += 0.8
    if (state.vars.reliefArrived === 1) rate = 0
    state.vars.reliefClock = clamp(reliefClock(state) + Math.max(0.2, rate), 0, 140)
    if (state.vars.reliefClock >= 100 && state.vars.reliefArrived !== 1) {
      state.vars.reliefArrived = 1
      if (t && !t.removed) t.morale = clamp(t.morale + 8, 5, 100)
      const r25 = army(state, 'kmt-25')
      if (r25 && !r25.removed) moveToward(state, r25, PEAK)
      say(state, narrative, 'border', '孟良崮', 'menglianggu.relief', {}, 'high', 0, true)
      addReport(state, 'court', '临沂', '援军突破阻援线，已进至孟良崮外围；各部准备应付两面作战。', 'high', 0, true)
    }
    if (state.vars.reliefArrived === 1 && t && !t.removed) t.morale = clamp(t.morale + 0.5, 5, 100)
    // 5. 阻援消耗
    if (state.vars.blocking === 1 && reliefClock(state) >= 35) {
      const b = army(state, 'pla-1')
      if (b && !b.removed) {
        damageArmy(b, 0.004, state)
        b.morale = clamp(b.morale - 0.25, 5, 100)
      }
      if (state.tick % 5 === 0) say(state, narrative, 'border', '界湖', 'menglianggu.block', {}, 'mid', 0, false)
    }
    // 6. 突围判定：74 师离开孟良崮、进到仍有敌军据守的城，就算走了
    if (t && !t.removed && t.pos.kind === 'city' && t.pos.city !== PEAK) {
      const c = state.cities[t.pos.city]
      if (c && c.owner === KMT && t.troops > 12000) state.vars.breakout = 1
    }
    void campaign
  },

  onBattleResolved(state, campaign, battle, winner, narrative): void {
    const t = targetArmy(state)
    if (battle.city === PEAK) {
      if (winner === 'attacker') {
        if (t && !t.removed) {
          t.morale = clamp(t.morale - 6, 5, 100)
          // 围歼的收尾：崮上的守军野战失利、垛庄已断、四邻多半在我手里，
          // 就判它建制被打散（引擎只按地形邻接算「合围」，这里把「退路与要点」一并算进去）。
          const enc = state.vars.encircle ?? 0
          const cut = state.cities.duozhuang.owner === PLA
          const reduced = t.troops <= t.initialTroops * 0.4
          if (enc >= 60 && cut && reduced) {
            const lost = t.troops
            state.casualties[KMT] = (state.casualties[KMT] ?? 0) + lost
            t.troops = 0
            t.removed = true
            t.inBattle = null
            state.vars.annihilated = 1
            say(state, narrative, 'border', '孟良崮', 'battle.annihilated', { place: '孟良崮' }, 'high', 0, true)
            addReport(state, 'court', '坦埠', '整编第 74 师建制已被打散，山上不再有成建制的抵抗。', 'high', 0, true)
          }
        }
        state.vars.peakPressure = (state.vars.peakPressure ?? 0) + 1
      } else if (winner === 'defender') {
        moraleOf(state, ['pla-1', 'pla-4', 'pla-9'], -3)
        state.vars.encircle = clamp((state.vars.encircle ?? 0) - 10, 0, 100)
      } else {
        state.vars.mengliangguWater = clamp((state.vars.mengliangguWater ?? 0) + 5, 0, 100)
        bump(state, 'reliefClock', 3)
      }
    }
    // 74 师被解决：孟良崮上的守备随之弃城，把城邑账本补上
    if (t && t.removed && state.cities[PEAK] && state.cities[PEAK].owner === KMT) {
      state.vars.annihilated = 1
      playerEnters(state, PEAK)
      state.cities[PEAK].garrison = 1000
      say(state, narrative, 'border', '孟良崮', 'menglianggu.aftermath', {}, 'high', 1, true)
      addReport(state, 'court', '坦埠', '整编第 74 师已被解决，山上的缴获正在清点；各纵按令转移。', 'high', 0, true)
    }
    void campaign
  },

  onCityCaptured(state, campaign, city, by, narrative): void {
    if (by === PLA && city.id === 'duozhuang') {
      state.vars.zhuang = 1
      const t = targetArmy(state)
      if (t && !t.removed) t.morale = clamp(t.morale - 10, 5, 100)
      state.vars.reliefClock = clamp(reliefClock(state) - 5, 0, 140)
      say(state, narrative, 'border', '垛庄', 'menglianggu.zhuang', {}, 'high', 0, true)
    }
    if (by === PLA && city.id === 'hama') {
      state.vars.reliefClock = clamp(reliefClock(state) - 5, 0, 140)
      const t = targetArmy(state)
      if (t && !t.removed) t.morale = clamp(t.morale - 4, 5, 100)
      say(state, narrative, 'border', '蛤蟆崮', 'menglianggu.compress', {}, 'mid', 1, true)
    }
    if (by === KMT && city.id === PEAK) {
      say(state, narrative, 'court', '孟良崮', 'menglianggu.relief', {}, 'low', 1, true)
    }
    void campaign
  },

  /**
   * 只给三处加成（方案第 3.5 节）：
   * 1. 我军攻孟良崮 ×1.15（合围已成、敌缺水）；
   * 2. 74 师守孟良崮 ×(1.35 − 缺水/200)（越到后头越守不住）；
   * 3. 援军攻我军阻援阵地 ×1.0（即不加成，写明是为了让「只在这三处给」这句话可核对）。
   */
  powerMod(state, campaign, armyId, side): number {
    const battle = state.battles.find(b => b.city === PEAK)
    if (!battle) return 1
    const a = army(state, armyId)
    if (!a || a.removed) return 1
    if (side === 'attacker' && a.faction === PLA && battle.attackerIds.includes(armyId)) return 1.15
    if (side === 'defender' && a.faction === KMT && battle.defenderIds.includes(armyId)) {
      const water = state.vars.mengliangguWater ?? 0
      return clamp(1.35 - water / 200, 0.85, 1.35)
    }
    if (side === 'attacker' && a.faction === KMT) return 1
    void campaign
    return 1
  },

  checkEnd(state, campaign): void {
    if (state.over) return
    const t = targetArmy(state)
    if (!t || t.removed) {
      // 74 师被解决的那一天不等于战役结束：战后还有一个 d7 要决（转移 / 追击 / 收容）。
      // 先等 d7 落地再结算，避免「打赢了却少一个决策」；最多等 30 日兜底。
      if (!state.resolvedNodes.includes('d7') && state.tick < 30) return
      void campaign
      end(state, 'annihilated')
      return
    }
    if (state.vars.breakout === 1) { end(state, 'breakout'); return }
    const ratio = t.troops / Math.max(1, t.initialTroops)
    if (state.vars.reliefArrived === 1 && state.tick >= 24) {
      end(state, ratio < 0.4 ? 'partial' : 'relief')
      return
    }
    if (playerTroops(state) < 60000) { end(state, 'relief'); return }
    if (state.tick >= 60) { end(state, ratio < 0.45 ? 'partial' : 'stalemate'); return }
    void campaign
  },

  score(state, campaign): OpsScore {
    const t = targetArmy(state)
    const dead = !t || t.removed
    const ratio = t ? t.troops / Math.max(1, t.initialTroops) : 0
    const kmtLoss = state.casualties[KMT] ?? 0
    const keep = playerTroops(state) / 215000
    const enc = state.vars.encircle ?? 0
    const parts: ScorePart[] = [
      { key: 'objective', label: '战役目标', value: dead ? 34 : ratio < 0.45 ? 22 : ratio < 0.7 ? 14 : 6, max: 34, note: dead ? '整编第 74 师被围歼' : ratio < 0.45 ? '重创未全歼' : '未达成围歼' },
      { key: 'enemy', label: '敌军折损', value: Math.round(clamp(kmtLoss / 90000, 0, 1) * 18), max: 18, note: '约 ' + Math.round(kmtLoss / 10000) + ' 万' },
      { key: 'preserve', label: '我部保存', value: Math.round(clamp((keep - 0.65) / 0.35, 0, 1) * 16), max: 16, note: '保存约 ' + Math.round(Math.min(1, keep) * 100) + '%' },
      { key: 'block', label: '阻援', value: Math.round(clamp(1 - reliefClock(state) / 90, 0, 1) * 12), max: 12, note: '援军接近度 ' + Math.round(reliefClock(state)) },
      { key: 'points', label: '要点控制', value: (own(state, 'duozhuang', PLA) ? 4 : 0) + (own(state, 'hama', PLA) ? 3 : 0) + (own(state, PEAK, PLA) ? 3 : 0), max: 10, note: '垛庄 / 蛤蟆崮 / 孟良崮' },
      { key: 'pace', label: '节奏', value: state.tick <= 24 ? 10 : state.tick <= 32 ? 7 : state.tick <= 45 ? 4 : 2, max: 10, note: '历 ' + state.tick + ' 日' },
    ]
    const raw = parts.reduce((s, p) => s + p.value, 0)
    const total = Math.min(100, Math.round(raw * campaign.difficulty[state.difficulty].scoreFactor))
    const grade: OpsScore['grade'] = total >= 75 ? 'S' : total >= 66 ? 'A' : total >= 54 ? 'B' : total >= 40 ? 'C' : 'D'
    const endings: Record<string, { title: string; text: string }> = {
      annihilated: { title: '孟良崮全歼', text: '整编第 74 师被围歼于孟良崮，山东战场的局面为之一变。围歼与阻援两头都撑住了。' },
      partial: { title: '重创未全歼', text: '74 师被重创，主力未能全部解决；外围援军压上，我军转入转移。' },
      relief: { title: '援军解围', text: '外围援军突破阻援线，与山上守军会合；围歼功败垂成。' },
      breakout: { title: '74 师突围', text: '包围圈没有闭严，74 师一部顺着退路走了出去。' },
      stalemate: { title: '相持', text: '两军在孟良崮一线相持不下，战役在漫长的对峙中结束。' },
    }
    const ending = endings[state.endingId ?? 'stalemate'] ?? endings.stalemate
    const deviation = dead
      ? (reliefClock(state) > 70 ? '围歼达成，但援军已逼近到崮下，代价比史实更大。' : '围歼达成，时间窗与史实相近。')
      : state.vars.reliefArrived === 1
        ? '援军先到，与史实不同。'
        : '未能完成围歼，包围圈闭口太慢或阻援失败。'
    return {
      grade, total, parts, endingId: state.endingId ?? 'stalemate',
      endingTitle: ending.title, endingText: ending.text,
      deviation,
      highlights: [
        { label: '74 师', value: dead ? '被围歼' : Math.round(ratio * 100) + '%' },
        { label: '合围度', value: Math.round(enc) + '/100' },
        { label: '援军接近', value: Math.round(reliefClock(state)) + '/140' },
        { label: '历时', value: state.tick + ' 日' },
      ],
      lines: dedupe(state.log).slice(-10),
    }
  },

  hud(state, campaign): { pressureText: string; objectiveText: string; stageText: string } {
    const t = targetArmy(state)
    const dead = !t || t.removed
    const status = dead ? '74 师已解决' : state.vars.reliefArrived === 1 ? '援军压到崮下' : (state.vars.encircle ?? 0) >= 60 ? '合围已成' : '收口之中'
    const stage = state.tick < 6 ? '割裂两翼' : state.tick < 12 ? '断退路与收口' : state.tick < 18 ? '压缩与阻援' : '总攻与善后'
    void campaign
    return {
      pressureText: status,
      objectiveText: own(state, PEAK, PLA) ? '孟良崮在我' : '孟良崮在敌手',
      stageText: stage,
    }
  },
}

function dedupe(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) if (out[out.length - 1] !== line) out.push(line)
  return out
}

export default rules
export { rules as mengliangguRules }
