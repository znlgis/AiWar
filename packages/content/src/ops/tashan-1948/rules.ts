import type {
  OpsArmyState, OpsBattle, OpsNarrative, OpsRules, OpsScore, OpsState, OpsTask, ScorePart, SourceId,
} from '@aiwar/sim'
import { addReport, armiesOf, clamp, damageArmy, recordCity, totalTroops } from '@aiwar/sim'
import { TASHAN_CORPUS } from './corpus.js'

// ---------------- 通用小工具 ----------------
function army(state: OpsState, id: string): OpsArmyState | undefined { return state.armies[id] }
function playerTroops(state: OpsState): number {
  return armiesOf(state, state.playerFaction).reduce((s, a) => s + (a.removed ? 0 : a.troops), 0)
}
function moveToward(state: OpsState, a: OpsArmyState, target: string, task: OpsTask = 'march'): void {
  if (a.removed) return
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
function holdAll(state: OpsState, task: OpsTask = 'hold'): void {
  for (const a of armiesOf(state, state.playerFaction)) {
    if (a.removed) continue
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.to
    if (here) moveToward(state, a, here, task)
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
function once(state: OpsState, tag: string): boolean {
  const key = 'said:' + tag
  if (state.vars[key]) return false
  state.vars[key] = 1
  return true
}

// 三个支撑点：任一失守，东进兵团就能直扑锦州。
const DEFENSE = ['tashan', 'baitaishan', 'tieluqiao'] as const
const DEFENSE_IDS: readonly string[] = DEFENSE
const HOME: Record<string, string> = {
  'pla-4col': 'tashan',
  'pla-11col': 'baitaishan',
  'pla-indep': 'tieluqiao',
  'pla-indep6': 'jiulongshan',
  'pla-artillery': 'tashan',
}
const FRONT = ['pla-4col', 'pla-11col', 'pla-indep'] as const

// ---------------- 语料 ----------------
function fillLine(t: string, p: Record<string, string>): string {
  return t.replace(/\{(\w+)\}/g, (_m: string, k: string) => p[k] ?? '')
}
/**
 * 取一条战报：先问 narrator，取不到再落回本役语料。
 * 单测里 rules 会被直接调用（此时 narrator 是空的通用池），若没有这一层兜底，
 * tashan.* 这类本役专属 key 会静默返回空串，战报变成空行。
 */
function pickLine(state: OpsState, narrative: OpsNarrative, kind: string, params: Record<string, string>): string {
  const salt = state.narrativeSalt++
  const fromNarrator = narrative.line(kind, params, salt)
  if (fromNarrator) return fromNarrator
  const pool = TASHAN_CORPUS[kind]
  if (pool && pool.length > 0) return fillLine(pool[Math.abs(salt) % pool.length] ?? pool[0] ?? '', params)
  return ''
}
function report(
  state: OpsState, narrative: OpsNarrative, source: SourceId, place: string, kind: string,
  params: Record<string, string> = {}, confidence: 'high' | 'mid' | 'low' = 'mid', delay = 0, important = true,
): void {
  const text = pickLine(state, narrative, kind, params)
  if (text) addReport(state, source, place, text, confidence, delay, important)
}

// ---------------- 规则 ----------------
const rules: OpsRules = {
  id: 'tashan-1948',

  opening(state, campaign, narrative): void {
    state.vars.stage = 0
    state.vars.casualty = 0
    state.vars.lineBreached = 0
    state.vars.jinzhouFall = 0
    state.vars.breachTick = 0
    state.vars.initialPlayer = playerTroops(state)
    state.vars.enemyInitial = totalTroops(state, armiesOf(state, 'kmt').map(a => a.id))
    report(state, narrative, 'court', '前指', 'opening.situation', {}, 'high', 0, true)
    addReport(state, 'scout', '锦西', '侦察：锦西、葫芦岛一带集结约十个师的兵力，番号包括第 54 军、第 62 军、整编第 95 师、第 39 军与暂编第 62 师。', 'mid', 1, true)
    addReport(state, 'note', '塔山', '任务：守住塔山堡—白台山一线，直到锦州总攻发起（第 12 日）。前沿三点是铁路桥、塔山堡、白台山。', 'high', 0, true)
    report(state, narrative, 'note', '塔山', 'tashan.hold', {}, 'mid', 1, false)
    void campaign
  },

  triggerNode(state, campaign): string | null {
    const has = (id: string) => state.resolvedNodes.includes(id)
    const day = state.tick
    const casualty = state.vars.casualty ?? 0
    const fighting = state.battles.length > 0 || DEFENSE_IDS.some(c => state.cities[c]?.besieged)
    if (!has('d1') && day >= 2) return 'd1'
    if (!has('d2') && has('d1') && (day >= 4 || fighting)) return 'd2'
    if (!has('d3') && has('d2') && (day >= 5 || fighting)) return 'd3'
    if (!has('d4') && has('d3') && (day >= 8 || casualty >= 0.16)) return 'd4'
    // 总攻日：第 12 日或锦州已下，二者先到者触发。
    if (!has('d5') && has('d4') && (day >= 12 || state.vars.jinzhouFall === 1)) return 'd5'
    if (!has('d6') && has('d5') && day >= 13) return 'd6'
    if (!has('d7') && has('d6') && day >= 15) return 'd7'
    void campaign
    return null
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    switch (nodeId) {
      case 'd1': {
        state.flags.d1 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.defenseDepth = 1
          for (const id of DEFENSE_IDS) state.cities[id].garrison += 1500
          fatigueOf(state, FRONT, -3)
          report(state, narrative, 'court', '塔山', 'tashan.depth', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.wideFront = 1
          for (const id of DEFENSE_IDS) state.cities[id].garrison += 400
          moraleOf(state, FRONT, 1)
          report(state, narrative, 'court', '塔山', 'tashan.wide', {}, 'mid', 0, true)
        } else {
          state.vars.forward = 1
          orderTo(state, ['pla-4col'], 'gaoqiao', 'assault')
          fatigueOf(state, ['pla-4col'], 6)
          moraleOf(state, ['pla-indep6'], -2)
          report(state, narrative, 'court', '高桥', 'tashan.forward', {}, 'mid', 0, true)
        }
        break
      }
      case 'd2': {
        state.flags.d2 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.reserve = 1
          const r6 = army(state, 'pla-indep6')
          if (r6) moveToward(state, r6, 'baitaishan')
          state.cities.tashan.garrison += 2000
          moraleOf(state, ['pla-4col'], 1)
          report(state, narrative, 'court', '白台山', 'tashan.reserve', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.noReserve = 1
          const r6 = army(state, 'pla-indep6')
          if (r6) moveToward(state, r6, 'tashan')
          state.cities.baitaishan.garrison = Math.max(300, state.cities.baitaishan.garrison - 1000)
          moraleOf(state, FRONT, 2)
          report(state, narrative, 'court', '塔山', 'tashan.allin', {}, 'mid', 0, true)
        } else {
          state.vars.halfReserve = 1
          const r6 = army(state, 'pla-indep6')
          if (r6) r6.troops = Math.max(1500, r6.troops - 1000)
          state.cities.tashan.garrison += 1000
          report(state, narrative, 'court', '九龙山', 'tashan.halfreserve', {}, 'mid', 0, true)
        }
        break
      }
      case 'd3': {
        state.flags.d3 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.counterAttack = 1
          for (const id of ['kmt-54', 'kmt-62', 'kmt-temp']) {
            const e = army(state, id)
            if (e && !e.removed) damageArmy(e, 0.03, state)
          }
          moraleOf(state, FRONT, 3)
          fatigueOf(state, FRONT, 3)
          report(state, narrative, 'border', '前沿', 'tashan.counter', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.holdFast = 1
          for (const id of DEFENSE_IDS) state.cities[id].garrison += 800
          for (const id of FRONT) {
            const a = army(state, id)
            if (a && !a.removed) a.troops = Math.max(500, a.troops - 800)
          }
          moraleOf(state, FRONT, 2)
          report(state, narrative, 'border', '前沿', 'tashan.holdfast', {}, 'mid', 0, true)
        } else {
          // 让出前沿不是「换个地方守」：塔山堡的工事修了几天，一让就等于把支撑点交给对方，
          // 城内只留少量兵力，对方下一轮攻击就能直接压到城下。
          state.vars.yieldFront = 1
          state.cities.tashan.garrison = 5200
          state.cities.tashan.grain = Math.max(0, state.cities.tashan.grain - 6)
          moraleOf(state, FRONT, -3)
          fatigueOf(state, FRONT, -4)
          orderTo(state, ['pla-4col'], 'baitaishan')
          report(state, narrative, 'border', '塔山', 'tashan.yield', {}, 'mid', 0, true)
        }
        break
      }
      case 'd4': {
        state.flags.d4 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.rotate = 1
          const r6 = army(state, 'pla-indep6')
          const col = army(state, 'pla-4col')
          if (r6 && col && !r6.removed && !col.removed) {
            const move = Math.min(2000, Math.max(0, r6.troops - 1500))
            r6.troops -= move
            col.troops += move
          }
          fatigueOf(state, FRONT, -8)
          moraleOf(state, FRONT, 2)
          report(state, narrative, 'court', '塔山', 'tashan.rotate', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.askReinforce = 1
          state.vars.reinforceDue = state.tick + 2
          moraleOf(state, FRONT, 1)
          report(state, narrative, 'court', '后方', 'tashan.askreinforce', {}, 'mid', 0, true)
        } else {
          state.vars.shrink = 1
          state.cities.tashan.garrison = Math.max(300, state.cities.tashan.garrison - 1500)
          state.cities.baitaishan.garrison = Math.max(300, state.cities.baitaishan.garrison - 800)
          fatigueOf(state, FRONT, -6)
          moraleOf(state, FRONT, -2)
          report(state, narrative, 'court', '塔山', 'tashan.shrink', {}, 'mid', 0, true)
        }
        break
      }
      case 'd5': {
        state.flags.d5 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.holdTotal = 1
          for (const id of DEFENSE_IDS) state.cities[id].garrison += 2000
          moraleOf(state, FRONT, 5)
          fatigueOf(state, FRONT, -2)
          report(state, narrative, 'border', '塔山', 'tashan.holdtotal', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          // 总攻日把主力拉出去反攻，正面就只剩炮兵团和城防守备，这是拿阵地换战机的冒险。
          state.vars.earlyCounter = 1
          state.cities.tashan.garrison = Math.max(300, state.cities.tashan.garrison - 5000)
          orderTo(state, ['pla-4col', 'pla-indep6'], 'gaoqiao', 'assault')
          fatigueOf(state, ['pla-4col'], 6)
          for (const id of ['pla-4col', 'pla-indep6']) {
            const a = army(state, id)
            if (a && !a.removed) a.troops = Math.max(500, a.troops - 1500)
          }
          moraleOf(state, FRONT, 2)
          report(state, narrative, 'border', '高桥', 'tashan.earlycounter', {}, 'mid', 0, true)
        } else {
          state.vars.waitChange = 1
          holdAll(state)
          fatigueOf(state, FRONT, -3)
          moraleOf(state, FRONT, -1)
          report(state, narrative, 'border', '塔山', 'tashan.wait', {}, 'mid', 0, true)
        }
        break
      }
      case 'd6': {
        state.flags.d6 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.disperse = 1
          for (const id of DEFENSE_IDS) state.cities[id].garrison += 1500
          fatigueOf(state, FRONT, -4)
          report(state, narrative, 'court', '塔山', 'tashan.disperse', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          // 避炮后撤，前沿让出去一段：工事带不走，下一轮要从更薄的阵地上顶。
          state.vars.fallBack = 1
          state.cities.tashan.garrison = Math.max(300, state.cities.tashan.garrison - 6000)
          state.cities.tieluqiao.garrison = Math.max(300, state.cities.tieluqiao.garrison - 1800)
          moraleOf(state, FRONT, -2)
          report(state, narrative, 'border', '塔山', 'tashan.fallback', {}, 'mid', 0, true)
        } else {
          state.vars.counterBattery = 1
          const navy = army(state, 'kmt-navy')
          if (navy && !navy.removed) damageArmy(navy, 0.3, state)
          const art = army(state, 'pla-artillery')
          if (art && !art.removed) art.troops = Math.max(500, art.troops - 300)
          fatigueOf(state, ['pla-artillery'], 2)
          report(state, narrative, 'border', '葫芦岛', 'tashan.counterbattery', {}, 'mid', 0, true)
        }
        break
      }
      case 'd7': {
        state.flags.d7 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.pursuit = 1
          orderTo(state, ['pla-4col', 'pla-11col', 'pla-indep'], 'jinxi')
          for (const a of armiesOf(state, 'kmt')) {
            if (a.removed) continue
            // 追击不只是捡装备：后撤的部队被咬住就会掉队、散失
            damageArmy(a, 0.035, state)
            a.morale = clamp(a.morale - 4, 5, 100)
          }
          moraleOf(state, FRONT, 4)
          fatigueOf(state, FRONT, 2)
          report(state, narrative, 'border', '锦西', 'tashan.pursuit', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.holdAfter = 1
          holdAll(state)
          for (const id of DEFENSE_IDS) state.cities[id].garrison += 500
          moraleOf(state, FRONT, 1)
          report(state, narrative, 'court', '塔山', 'tashan.holdafter', {}, 'mid', 0, true)
        } else {
          state.vars.withdrawRest = 1
          for (const a of armiesOf(state, state.playerFaction)) {
            const home = HOME[a.id]
            if (home) moveToward(state, a, home, 'rest')
          }
          fatigueOf(state, FRONT, -10)
          moraleOf(state, FRONT, -1)
          report(state, narrative, 'court', '塔山', 'tashan.withdraw', {}, 'mid', 0, true)
        }
        break
      }
      default:
        break
    }
    void campaign
  },

  aiTick(state, campaign, narrative): void {
    if (state.over) return
    const day = state.tick
    // 东进兵团分批投入：先头两个军第 2 日沿铁路东进，暂编师第 3 日跟进，
    // 第 6 日整编师压向铁路桥，第 9 日又一个军投入塔山正面。
    if (day === 2) {
      orderTo(state, ['kmt-54', 'kmt-62'], 'tashan')
      if (once(state, 'firstWave')) report(state, narrative, 'scout', '铁路', 'tashan.arrive', {}, 'high', 0, true)
    }
    // 难度体现在对方添油的节奏：越高档，后续部队压得越早。
    const faster = state.difficulty === 'hell' ? 2 : state.difficulty === 'hard' ? 1 : 0
    if (day === 3) orderTo(state, ['kmt-temp'], 'baitaishan')
    if (day === 6 - faster) orderTo(state, ['kmt-95'], 'tieluqiao')
    if (day === 9 - faster) orderTo(state, ['kmt-39'], 'tashan')
    // 到阵前即转入攻击。只有已经抵达、且没有更急命令的部队才接手，避免半路被打断。
    for (const a of armiesOf(state, 'kmt')) {
      if (a.removed || a.inBattle) continue
      if (a.id === 'kmt-navy' || a.id === 'kmt-jinzhou') continue
      if (a.pos.kind !== 'city') continue
      const city = state.cities[a.pos.city]
      if (!city || city.owner !== 'pla') continue
      if (a.order?.task === 'assault' || a.order?.task === 'strike') continue
      a.order = { task: 'assault', target: a.pos.city, sinceTick: state.tick, arrived: true, waitTicks: 0 }
      a.route = []
    }
    // 锦州既下：东进兵团失去意义，向锦西、葫芦岛方向收拢。
    if (state.vars.jinzhouFall === 1 && day >= 15 && once(state, 'kmtWithdraw')) {
      for (const a of armiesOf(state, 'kmt')) {
        if (a.removed || a.id === 'kmt-navy' || a.id === 'kmt-jinzhou') continue
        moveToward(state, a, a.id === 'kmt-temp' ? 'gaoqiao' : 'jinxi', 'retreat')
      }
      report(state, narrative, 'scout', '锦西', 'tashan.retreat', {}, 'high', 0, true)
    }
    // 减员过重的部队轮换回锦西，恢复一点再上来（体现对方是逐次添油，不是一次性全压）。
    for (const id of ['kmt-54', 'kmt-62', 'kmt-95', 'kmt-39', 'kmt-temp']) {
      const a = army(state, id)
      if (!a || a.removed || a.inBattle) continue
      if (a.troops > a.initialTroops * 0.35) continue
      if (a.pos.kind === 'city' && (a.pos.city === 'jinxi' || a.pos.city === 'huludao' || a.pos.city === 'gaoqiao')) continue
      moveToward(state, a, 'jinxi', 'retreat')
    }
    void campaign
  },

  onTick(state, campaign, narrative): void {
    const day = state.tick
    // 阶段：0 战前 / 1 首日猛攻 / 2 持续消耗 / 3 总攻日 / 4 锦州已下
    if (!state.vars.jinzhouFall) {
      state.vars.stage = day >= 12 ? 3 : day >= 6 ? 2 : day >= 3 ? 1 : 0
    } else {
      state.vars.stage = 4
    }
    // 伤亡率：以开局兵力为分母，供告急与结评分档
    const initial = state.vars.initialPlayer ?? 0
    state.vars.casualty = initial > 0 ? clamp(1 - playerTroops(state) / initial, 0, 1) : 0
    // 第 12 日：锦州总攻，锦州易手
    if (!state.vars.jinzhouFall && day >= 12) {
      state.vars.jinzhouFall = 1
      state.vars.stage = 3
      const jz = state.cities.jinzhou
      const from = jz.owner
      jz.owner = 'pla'
      jz.garrison = Math.max(2000, Math.round(jz.garrison * 0.1))
      jz.grain = Math.max(5, jz.grain)
      recordCity(state, { city: jz.id, name: jz.name, tick: state.tick + 1, from, to: 'pla', cause: 'assault' })
      const garrison = army(state, 'kmt-jinzhou')
      if (garrison && !garrison.removed) { garrison.removed = true; garrison.troops = 0 }
      if (!state.citiesTaken.includes('jinzhou')) state.citiesTaken.push('jinzhou')
      report(state, narrative, 'court', '锦州', 'tashan.jinzhou', {}, 'high', 0, true)
      state.log.push('第' + (state.tick + 1) + '日：锦州攻克')
    }
    // 锦州既下，对方士气逐日下沉
    if (state.vars.jinzhouFall && day >= 13) {
      for (const a of armiesOf(state, 'kmt')) {
        if (!a.removed) a.morale = clamp(a.morale - 0.6, 5, 100)
      }
    }
    // 防线被突破：三个支撑点任一易手
    const lost = DEFENSE_IDS.filter(id => state.cities[id]?.owner !== 'pla')
    if (lost.length > 0 && !state.vars.lineBreached) {
      state.vars.lineBreached = 1
      state.vars.breachTick = day
      report(state, narrative, 'border', state.cities[lost[0]!]?.name ?? '前沿', 'tashan.line', {}, 'high', 0, true)
      state.log.push('第' + (state.tick + 1) + '日：' + (state.cities[lost[0]!]?.name ?? '前沿') + '失守')
    }
    // 请求的增援到位
    if (state.vars.askReinforce && day >= (state.vars.reinforceDue ?? 0) && once(state, 'reinforce')) {
      const col = army(state, 'pla-4col')
      if (col && !col.removed) {
        col.troops += 2500
        col.morale = clamp(col.morale + 4, 5, 100)
      }
      report(state, narrative, 'court', '塔山', 'tashan.relief', {}, 'high', 0, true)
    }
    // 被打散的守军自动回防：只在玩家没有下过命令时接手动，避免覆盖决策
    for (const id of FRONT) {
      const a = army(state, id)
      if (!a || a.removed || a.inBattle || a.order) continue
      const home = HOME[id]
      if (!home || state.cities[home]?.owner !== 'pla') continue
      if (a.pos.kind === 'city' && a.pos.city === home) continue
      moveToward(state, a, home)
    }
    if (day % 6 === 0 && !state.vars.lineBreached) report(state, narrative, 'border', '塔山', 'tashan.hold', {}, 'mid', 1, false)
    void campaign
  },

  onBattleResolved(state, campaign, battle: OpsBattle, winner, narrative): void {
    const place = battle.city ? state.cities[battle.city]?.name : battle.place
    if (battle.city && DEFENSE_IDS.includes(battle.city)) {
      if (winner === 'attacker') {
        moraleOf(state, FRONT, -2)
        report(state, narrative, 'border', place ?? '前沿', 'tashan.battle_lost', {}, 'high', 1, true)
      } else if (winner === 'defender') {
        moraleOf(state, FRONT, 2)
        report(state, narrative, 'border', place ?? '前沿', 'tashan.battle_win', {}, 'high', 1, true)
      }
    }
    void campaign
  },

  powerMod(state, campaign, armyId, side): number {
    const a = state.armies[armyId]
    if (!a || a.removed) return 1
    const here = a.pos.kind === 'city' ? a.pos.city : undefined
    if (!here || !DEFENSE_IDS.includes(here)) return 1
    // 我军守三点：工事与纵深加成
    if (a.faction === state.playerFaction && side === 'defender') return 1.25
    // 对方攻三点：正面窄、展不开；有海上舰炮支援后火力稍增
    if (a.faction !== state.playerFaction && side === 'attacker') {
      const navy = state.armies['kmt-navy']
      const navyFire = !!navy && !navy.removed && state.tick >= 5
      return 0.9 * (navyFire ? 1.05 : 1)
    }
    void campaign
    return 1
  },

  checkEnd(state, campaign): void {
    if (state.over) return
    const mainLost = ['pla-4col', 'pla-11col'].every(id => {
      const a = state.armies[id]
      return !a || a.removed
    })
    if (mainLost || playerTroops(state) < 5000) { end(state, 'fall'); return }
    // 防线被突破：给两天抢救时间，补不上即判失守
    if (state.vars.lineBreached && state.tick >= (state.vars.breachTick ?? 0) + 2) { end(state, 'breakthrough'); return }
    if (state.vars.jinzhouFall) {
      if (state.tick >= 24) {
        const casualty = state.vars.casualty ?? 1
        end(state, casualty <= 0.26 ? 'heroic' : casualty >= 0.42 ? 'costly' : 'held')
      }
      return
    }
    if (state.tick >= 36) { end(state, 'stalemate'); return }
    void campaign
  },

  score(state, campaign): OpsScore {
    const held = DEFENSE_IDS.filter(id => state.cities[id]?.owner === state.playerFaction).length
    const casualty = state.vars.casualty ?? 1
    const enemyInitial = state.vars.enemyInitial ?? 1
    const enemyLost = Math.max(0, state.casualties.kmt ?? 0)
    const enemyLossRatio = clamp(enemyLost / Math.max(1, enemyInitial), 0, 1)
    const histPicks = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].filter(id => state.flags[id] === 1).length
    const breached = state.vars.lineBreached === 1
    const parts: ScorePart[] = [
      {
        key: 'objective',
        label: '战役目标',
        value: breached
          ? (state.vars.jinzhouFall ? 14 : 4)
          : state.vars.jinzhouFall
            ? (held === 3 ? 30 : held >= 1 ? 20 : 8)
            : (held >= 2 ? 12 : 4),
        max: 30,
        note: breached ? '防线被突破，阻击任务失败' : state.vars.jinzhouFall ? '锦州攻克，阻击任务完成' : '总攻未发起，任务未完成',
      },
      {
        key: 'line',
        label: '阵地完整',
        value: Math.round((held / 3) * 14),
        max: 14,
        note: '三处支撑点保住 ' + held + ' 处',
      },
      {
        key: 'casualty',
        label: '队伍保存',
        value: Math.round(clamp((0.55 - casualty) / 0.35, 0, 1) * 22),
        max: 22,
        note: '减员约 ' + Math.round(casualty * 100) + '%',
      },
      {
        key: 'enemy',
        label: '对方折损',
        value: Math.round(enemyLossRatio * 14),
        max: 14,
        note: '约 ' + Math.round(enemyLost / 1000) + ' 千人',
      },
      {
        key: 'hold',
        label: '守备时间',
        value: Math.round(clamp(state.tick / 12, 0, 1) * 10),
        max: 10,
        note: '历 ' + state.tick + ' 日',
      },
      {
        key: 'command',
        label: '指挥决断',
        value: Math.round((histPicks / 7) * 10),
        max: 10,
        note: '史实决断 ' + histPicks + '/7',
      },
    ]
    const raw = parts.reduce((s, p) => s + p.value, 0)
    let total = Math.min(100, Math.round(raw * (campaign.difficulty[state.difficulty]?.scoreFactor ?? 1)))
    // 任务失败时不许靠「守备时间 / 减员少」把总分刷上去：评级必须与结局一致。
    const endId = state.endingId
    if (endId === 'fall') total = Math.min(total, 20)
    else if (endId === 'breakthrough') total = Math.min(total, 46)
    else if (endId === 'stalemate') total = Math.min(total, 48)
    const grade: OpsScore['grade'] = total >= 75 ? 'S' : total >= 66 ? 'A' : total >= 54 ? 'B' : total >= 40 ? 'C' : 'D'
    const endings: Record<string, { title: string; text: string }> = {
      held: { title: '塔山未越', text: '锦州攻克，东进兵团始终未能越过塔山一线。阻击任务完成，与史实主线相符。' },
      heroic: { title: '以少守多', text: '塔山一线岿然不动，队伍保存较好，锦州如期攻克。这是一场干净的阻击。' },
      costly: { title: '惨胜', text: '阵地守住了，锦州也攻下了，但前沿部队减员过重，胜得极苦。' },
      breakthrough: { title: '防线被突破', text: '铁路桥—白台山一线被撕开，东进兵团直扑锦州，攻锦部队腹背受敌。' },
      fall: { title: '全线动摇', text: '主力在连续猛攻中失去建制，塔山一线不复成阵，阻援任务失败。' },
      stalemate: { title: '长期对峙', text: '双方在狭窄正面上反复拉锯，直到战役上限仍未分出结果。' },
    }
    const ending = endings[state.endingId ?? 'stalemate'] ?? endings.stalemate!
    const deviation = state.vars.lineBreached
      ? '防线被撕开，与史实「塔山未越」的结局相反。'
      : state.vars.jinzhouFall
        ? (casualty >= 0.42 ? '守住了阵地，但减员远超史实口径，属惨胜。' : '守住阵地、锦州如期攻克，与史实主线一致。')
        : '未能撑到锦州总攻。'
    return {
      grade,
      total,
      parts,
      endingId: state.endingId ?? 'stalemate',
      endingTitle: ending.title,
      endingText: ending.text,
      deviation,
      highlights: [
        { label: '阵地', value: held + '/3' },
        { label: '减员', value: Math.round(casualty * 100) + '%' },
        { label: '锦州', value: state.vars.jinzhouFall ? '已克' : '未克' },
        { label: '历时', value: state.tick + ' 日' },
      ],
      lines: dedupe(state.log).slice(-10),
    }
  },

  hud(state, campaign): { pressureText: string; objectiveText: string; stageText: string } {
    const stage = state.vars.jinzhouFall ? '锦州已下' : state.tick >= 12 ? '总攻日'
      : state.tick >= 6 ? '持续猛攻' : state.tick >= 3 ? '首日猛攻' : '进入阵地'
    const held = DEFENSE_IDS.filter(id => state.cities[id]?.owner === state.playerFaction).length
    void campaign
    return {
      pressureText: state.vars.lineBreached ? '防线有缺口' : '防线完整 ' + held + '/3',
      objectiveText: state.vars.jinzhouFall ? '阻击任务完成' : '顶到第 12 日总攻',
      stageText: stage,
    }
  },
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
export { rules as tashanRules }
