import type {
  OpsNarrative, OpsRules, OpsScore, OpsState, OpsArmyState, OpsTask, ScorePart, SourceId,
} from '@aiwar/sim'
import { armiesOf, addReport, clamp, damageArmy, recordCity } from '@aiwar/sim'
import { SUIYANG_CORPUS } from './corpus.js'

// ---------------- 通用小工具 ----------------
const TANG = 'tang'
const YAN = 'yan'
/** 江淮四州：睢阳守城的全部意义在于这四州仍在唐手 */
const HUAI_CITIES = ['linhuai', 'sizhou', 'chuzhou', 'yangzhou'] as const
/** 燕军各部的后方：久攻不下就退回去休整，否则数波兵力会叠在一处把兵力比推过崩溃线 */
const YAN_HOME: Record<string, string> = {
  'yan-yin': 'chenliu',
  'yan-main': 'bianzhou',
  'yan-xu': 'xuchang',
  'yan-qiao': 'qiao',
  'yan-qi': 'bianzhou',
  'yan-siege': 'chenliu',
  'yan-luoyang': 'luoyang',
  'yan-xuzhou': 'xuzhou',
}

function army(state: OpsState, id: string): OpsArmyState | undefined {
  const a = state.armies[id]
  return a && !a.removed ? a : undefined
}
function troopsAt(state: OpsState, city: string, faction: string): number {
  return armiesOf(state, faction)
    .filter(a => a.pos.kind === 'city' && a.pos.city === city)
    .reduce((s, a) => s + a.troops, 0)
}
function yanAt(state: OpsState, city: string): number {
  return troopsAt(state, city, YAN)
}
function playerTroops(state: OpsState): number {
  return armiesOf(state, state.playerFaction).reduce((s, a) => s + a.troops, 0)
}
function huaiHeld(state: OpsState): boolean {
  return HUAI_CITIES.every(id => state.cities[id]?.owner === TANG)
}
function cityOf(state: OpsState, id: string) {
  return state.cities[id]
}
function moveToward(state: OpsState, a: OpsArmyState, target: string, task: OpsTask = 'march'): void {
  // 已经在目标城就不重复下令，避免把「抵达后驻守」冲成「原地行军」
  if (task === 'march' && a.pos.kind === 'city' && a.pos.city === target) return
  a.order = { task, target, sinceTick: state.tick, arrived: false, waitTicks: 0 }
  a.route = []
}
function orderTo(state: OpsState, ids: readonly string[], target: string, task: OpsTask = 'march'): void {
  for (const id of ids) {
    const a = army(state, id)
    if (a) moveToward(state, a, target, task)
  }
}
function orderAll(state: OpsState, target: string, task: OpsTask = 'march'): void {
  for (const a of armiesOf(state, state.playerFaction)) moveToward(state, a, target, task)
}
function holdAll(state: OpsState): void {
  for (const a of armiesOf(state, state.playerFaction)) {
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.to
    moveToward(state, a, here, 'hold')
  }
}
function moraleOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = army(state, id)
    if (a) a.morale = clamp(a.morale + delta, 5, 100)
  }
}
function fatigueOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) {
    const a = army(state, id)
    if (a) a.fatigue = clamp(a.fatigue + delta, 0, 100)
  }
}
// ---------------- 语料 ----------------
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '')
}
/**
 * 取一条战报正文：先问 narrator（packs.ts 接线时是「通用 BASE + 本役专属」合并后的池），
 * 取不到再用本役语料兜底。兜底的理由与淝水一致：单测会用 makeOpsNarrator() 直接驱动 rules，
 * 那时 narrative 里没有本役语料，suiyang.* 这类 key 会静默返回空串，战报变成空行。
 */
function sayLine(state: OpsState, narrative: OpsNarrative, kind: string, params: Record<string, string> = {}): string {
  const salt = state.narrativeSalt++
  const fromNarrator = narrative.line(kind, params, salt)
  if (fromNarrator) return fromNarrator
  const pool = SUIYANG_CORPUS[kind]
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

// ---------------- 城陷与结局 ----------------
/**
 * 睢阳失守：城邑易手、残部南走临淮、记录城陷日。断粮、弃城、燕军破城三条路径都收在这里，
 * 保证「结局判定」只看一个变量（vars.fallTick），不会出现两套口径。
 */
function fallCity(state: OpsState, narrative: OpsNarrative, reason: string): void {
  if ((state.vars.fallTick ?? -1) >= 0) return
  const city = state.cities.suiyang
  if (!city) return
  const wasTang = city.owner === TANG
  city.owner = YAN
  city.garrison = Math.max(300, Math.round(city.initialGarrison * 0.2))
  city.besieged = false
  if (wasTang) {
    recordCity(state, { city: city.id, name: city.name, tick: state.tick + 1, from: TANG, to: YAN, cause: 'siege' })
  }
  state.vars.fallTick = state.tick
  state.vars.fallReason = reason === 'grain' ? 1 : reason === 'abandon' ? 2 : 3
  state.vars.holdDays = Math.max(state.vars.holdDays ?? 0, state.tick)
  // 残部突围南走江淮纵深（泗州）：守城将士不是凭空消失，这一段用「移驻 + 士气折损」表示。
  // 不走临淮是因为东道偏师可能正压在临淮城下——残部挤进去只会被再打一仗，江淮既全也无人可守。
  for (const a of armiesOf(state, TANG)) {
    if (a.id === 'tang-linhuai') continue
    a.pos = { kind: 'city', city: 'sizhou' }
    a.order = null
    a.route = []
    a.inBattle = null
    a.morale = clamp(a.morale - 6, 5, 100)
    a.fatigue = clamp(a.fatigue + 6, 0, 100)
  }
  const cityName = '睢阳'
  say(state, narrative, 'border', cityName, 'suiyang.fall', {}, 'high', 0, true)
  addReport(
    state, 'court', '江淮',
    huaiHeld(state)
      ? '睢阳既失，江淮漕运尚通：临淮、扬州诸镇皆在唐手，南道未断。'
      : '睢阳既失，江淮诸镇亦有失守者，南道为之震动。',
    'high', 1, true,
  )
  if (huaiHeld(state)) say(state, narrative, 'note', '江淮', 'suiyang.jianghuai', {}, 'mid', 1, false)
}

/** 燕军久攻不下则退兵休整：不这样，第二波会与第一波叠在同一城里 */
function withdraw(state: OpsState, ids: readonly string[]): void {
  for (const id of ids) {
    const a = army(state, id)
    if (!a || a.faction !== YAN) continue
    const home = YAN_HOME[id]
    if (!home) continue
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.from
    if (here === home) continue
    moveToward(state, a, home)
  }
}

const rules: OpsRules = {
  id: 'suiyang-757',

  opening(state, campaign, narrative): void {
    state.vars.grain = 30
    state.vars.holdDays = 0
    state.vars.reliefAsked = 0
    state.vars.jianghuai = 1
    state.vars.wave = 0
    state.vars.battlesDone = 0
    state.vars.starving = 0
    state.vars.fallTick = -1
    state.vars.fallReason = 0
    say(state, narrative, 'court', '睢阳', 'opening.situation', {}, 'high', 0, true)
    addReport(state, 'envoy', '临淮', '朝廷以睢阳为江淮门户，命守将固守；临淮诸镇各守境土，援兵须候朝命。', 'high', 0, false)
    addReport(state, 'counsel', '睢阳', '城中兵不满万，粮储约可支月余；燕军自汴州南下，前锋已过陈留。', 'mid', 1, false)
    void campaign
  },

  triggerNode(state, campaign): string | null {
    const has = (id: string) => state.resolvedNodes.includes(id)
    const day = state.tick
    const grain = state.vars.grain ?? 30
    if (!has('d1') && day >= 2) return 'd1'
    if (!has('d2') && has('d1') && (day >= 5 || yanAt(state, 'suiyang') > 0)) return 'd2'
    if (!has('d3') && has('d2') && (day >= 9 || grain <= 8)) return 'd3'
    if (!has('d4') && has('d3') && day >= 13) return 'd4'
    if (!has('d5') && has('d4') && (day >= 20 || (state.vars.reliefAsked ?? 0) >= 2)) return 'd5'
    if (!has('d6') && has('d5') && day >= 26) return 'd6'
    if (!has('d7') && has('d6') && (day >= 31 || grain <= 2)) return 'd7'
    if (!has('d8') && has('d7') && ((state.vars.fallTick ?? -1) >= 0 || day >= 46)) return 'd8'
    void campaign
    return null
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    switch (nodeId) {
      // 守不守睢阳：守是全部后续机制的前提；退与走的代价是门户立失
      case 'd1': {
        state.flags.d1 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.defend = 1
          orderAll(state, 'suiyang', 'hold')
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], 2)
          addReport(state, 'court', '睢阳', '守将集诸校于庭：睢阳在则江淮在，此城不可议弃。', 'high', 0, true)
          say(state, narrative, 'note', '睢阳', 'suiyang.hold', {}, 'high', 0, false)
        } else if (optionId === 'opt2') {
          state.vars.pullBack = 1
          orderAll(state, 'linhuai')
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan', 'tang-linhuai'], -3)
          say(state, narrative, 'court', '睢阳', 'suiyang.jianghuai', {}, 'mid', 1, true)
          fallCity(state, narrative, 'abandon')
        } else {
          state.vars.abandon = 1
          orderAll(state, 'yangzhou')
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -6)
          say(state, narrative, 'court', '睢阳', 'suiyang.jianghuai', {}, 'low', 1, true)
          fallCity(state, narrative, 'abandon')
        }
        break
      }
      // 城防：分段守 + 夜袭是史实打法，也是全役唯一能「回一点粮」的机制入口
      case 'd2': {
        state.flags.d2 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.nightRaid = 1
          state.vars.defense = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], 2)
          fatigueOf(state, ['tang-shou', 'tang-xu'], 2)
          say(state, narrative, 'note', '睢阳', 'suiyang.hold', {}, 'high', 0, false)
        } else if (optionId === 'opt2') {
          state.vars.holdTight = 1
          fatigueOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -3)
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -1)
          addReport(state, 'court', '睢阳', '闭门死守，四门皆闭，城中分陴而守，不复出城。', 'mid', 0, false)
        } else {
          state.vars.sortie = 1
          for (const id of ['tang-shou', 'tang-xu', 'tang-nan']) {
            const a = army(state, id)
            if (a) damageArmy(a, 0.03, state)
          }
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], 4)
          fatigueOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], 5)
          const foe = armiesOf(state, YAN).find(a => a.pos.kind === 'city' && a.pos.city === 'suiyang')
          if (foe) {
            damageArmy(foe, 0.03, state)
            foe.morale = clamp(foe.morale - 2, 5, 100)
          } else {
            const rear = army(state, 'yan-yin')
            if (rear) rear.fatigue = clamp(rear.fatigue + 3, 0, 100)
          }
          say(state, narrative, 'border', '睢阳', 'battle.start', { place: '睢阳' }, 'mid', 0, true)
        }
        break
      }
      // 粮尽：求援是史实主线；抄掠敌屯能换几天粮，但拿的是人命换时间；突围即弃城
      case 'd3': {
        state.flags.d3 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.askRelief = 1
          state.vars.reliefAsked = (state.vars.reliefAsked ?? 0) + 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -1)
          say(state, narrative, 'envoy', '睢阳', 'suiyang.grain', {}, 'high', 0, true)
          addReport(state, 'court', '临淮', '睢阳遣使告急，请临淮分兵来援。', 'mid', 1, false)
        } else if (optionId === 'opt2') {
          state.vars.forageEnemy = 1
          state.vars.grain = (state.vars.grain ?? 30) + 4
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -1)
          fatigueOf(state, ['tang-shou', 'tang-xu'], 3)
          const foe = armiesOf(state, YAN).find(a => a.pos.kind === 'city' && a.pos.city === 'suiyang')
          if (foe) {
            damageArmy(foe, 0.02, state)
            foe.morale = clamp(foe.morale - 1, 5, 100)
          }
          say(state, narrative, 'note', '睢阳', 'suiyang.nightraid', {}, 'mid', 1, true)
        } else {
          state.vars.breakout1 = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -3)
          say(state, narrative, 'court', '睢阳', 'suiyang.jianghuai', {}, 'low', 1, true)
          fallCity(state, narrative, 'abandon')
        }
        break
      }
      // 求援使者：南霁云突围是本役最著名的动作；他离城期间守军少两千，城防随之变薄
      case 'd4': {
        state.flags.d4 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.reliefAsked = (state.vars.reliefAsked ?? 0) + 1
          state.vars.nanAway = 1
          state.vars.nanLeaveTick = state.tick
          orderTo(state, ['tang-nan'], 'linhuai')
          moraleOf(state, ['tang-nan', 'tang-shou'], 3)
          say(state, narrative, 'envoy', '睢阳', 'suiyang.relief', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.noEnvoy = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -2)
          state.vars.grain = (state.vars.grain ?? 30) - 1
          addReport(state, 'court', '睢阳', '外援既不可恃，城中闭门自守，不复遣使。', 'mid', 0, false)
        } else {
          state.vars.reliefAsked = (state.vars.reliefAsked ?? 0) + 2
          state.vars.manyEnvoy = 1
          for (const id of ['tang-shou', 'tang-xu']) {
            const a = army(state, id)
            if (a) damageArmy(a, 0.01, state)
          }
          moraleOf(state, ['tang-shou', 'tang-xu'], -1)
          say(state, narrative, 'envoy', '睢阳', 'suiyang.relief', {}, 'mid', 1, true)
        }
        break
      }
      // 临淮观望：再催＝史实（仍不来）；许以重利＝改写线，援军真的动
      case 'd5': {
        state.flags.d5 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.urgeAgain = 1
          state.vars.reliefAsked = (state.vars.reliefAsked ?? 0) + 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -1)
          say(state, narrative, 'envoy', '临淮', 'suiyang.relief', {}, 'mid', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.giveUpRelief = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -3)
          state.vars.grain = (state.vars.grain ?? 30) - 1
          addReport(state, 'court', '睢阳', '援兵既不可望，城中不复言援，专意守陴。', 'mid', 0, false)
        } else {
          state.vars.bribe = 1
          state.vars.reliefOut = 1
          state.vars.reliefAsked = (state.vars.reliefAsked ?? 0) + 1
          state.vars.grain = (state.vars.grain ?? 30) - 1
          addReport(state, 'envoy', '临淮', '睢阳许以江淮财赋之利，临淮诸将议而心动，始治舟车。', 'mid', 0, true)
        }
        break
      }
      // 劝降：拒降是全城死守的士气来源；议和能换几天修城时间；降则城即易手
      case 'd6': {
        state.flags.d6 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.refuse = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], 4)
          for (const a of armiesOf(state, YAN)) {
            if (a.pos.kind === 'city' && a.pos.city === 'suiyang') a.morale = clamp(a.morale - 1, 5, 100)
          }
          say(state, narrative, 'court', '睢阳', 'suiyang.refuse', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.parley = 1
          state.vars.grain = (state.vars.grain ?? 30) + 3
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], -2)
          for (const a of armiesOf(state, YAN)) {
            if (a.pos.kind === 'city' && a.pos.city === 'suiyang') {
              a.order = { task: 'hold', target: 'suiyang', sinceTick: state.tick, arrived: true, waitTicks: 0 }
            }
          }
          say(state, narrative, 'envoy', '睢阳', 'suiyang.parley', {}, 'mid', 0, true)
        } else {
          state.vars.yield = 1
          say(state, narrative, 'court', '睢阳', 'suiyang.jianghuai', {}, 'low', 0, true)
          fallCity(state, narrative, 'abandon')
          state.over = true
          state.endingId = 'lost'
        }
        break
      }
      // 城守将尽：死守是史实；突围能保住一些部众，但城即弃
      case 'd7': {
        state.flags.d7 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.lastStand = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan'], 5)
          fatigueOf(state, ['tang-shou', 'tang-xu'], -2)
          const city = cityOf(state, 'suiyang')
          if (city && city.owner === TANG) city.garrison += 200
          state.vars.grain = (state.vars.grain ?? 30) - 1
          say(state, narrative, 'note', '睢阳', 'suiyang.starving', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.breakout2 = 1
          for (const a of armiesOf(state, TANG)) {
            if (a.id === 'tang-linhuai') continue
            a.pos = { kind: 'city', city: 'linhuai' }
            a.order = null
            a.route = []
            a.morale = clamp(a.morale - 4, 5, 100)
          }
          say(state, narrative, 'court', '睢阳', 'suiyang.fall', {}, 'high', 1, true)
          fallCity(state, narrative, 'abandon')
        } else {
          state.vars.yield = 1
          say(state, narrative, 'court', '睢阳', 'suiyang.jianghuai', {}, 'low', 0, true)
          fallCity(state, narrative, 'abandon')
          state.over = true
          state.endingId = 'lost'
        }
        break
      }
      // 后事：保江淮是史实；弃守南撤则江淮门户尽失
      case 'd8': {
        state.flags.d8 = optionId === 'opt1' ? 1 : 2
        if (optionId === 'opt1') {
          state.vars.keepHuai = 1
          const lh = cityOf(state, 'linhuai')
          if (lh) lh.garrison += 1500
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan', 'tang-linhuai'], 3)
          say(state, narrative, 'court', '江淮', 'suiyang.court', {}, 'high', 0, true)
          addReport(state, 'court', '江淮', '江淮诸镇各上表言睢阳之功，转输如故，南道赖以不坠。', 'high', 1, true)
        } else if (optionId === 'opt3') {
          state.vars.selfBlame = 1
          moraleOf(state, ['tang-shou', 'tang-xu', 'tang-nan', 'tang-linhuai'], -2)
          state.vars.grain = (state.vars.grain ?? 30) - 1
          addReport(state, 'court', '江淮', '守将上表自劾，不请功赏；朝议未下，江淮诸镇亦未得增戍。', 'mid', 0, false)
        } else {
          state.vars.retreatSouth = 1
          const lh = cityOf(state, 'linhuai')
          if (lh && lh.owner === TANG) {
            lh.owner = YAN
            lh.garrison = Math.max(300, Math.round(lh.garrison * 0.3))
            recordCity(state, { city: lh.id, name: lh.name, tick: state.tick + 1, from: TANG, to: YAN, cause: 'empty' })
          }
          orderTo(state, ['tang-linhuai'], 'yangzhou')
          moraleOf(state, ['tang-linhuai'], -4)
          say(state, narrative, 'court', '临淮', 'suiyang.jianghuai', {}, 'low', 1, true)
        }
        break
      }
      default:
        break
    }
    void campaign
  },

  // 燕军分波而来：每一波都等于史上的一次攻城，打完退回去休整，再换下一支上来。
  // 分波是硬约束——十余万若一日压到城下，一万人守军会被「兵力比 ≥2.6」的引擎终局规则直接碾掉。
  aiTick(state, campaign, narrative): void {
    if (state.over) return
    const city = state.cities.suiyang
    if (!city) return
    const day = state.tick
    const wave = state.vars.wave ?? 0
    const done = state.vars.battlesDone ?? 0
    // 难度落到「到位日」上：hard/hell 的燕军分波来得更早，城下压力窗口更窄
    const early = state.difficulty === 'hell' ? -4 : state.difficulty === 'hard' ? -2 : 0
    if ((state.vars.fallTick ?? -1) < 0) {
      if (wave === 0 && day >= 2) {
        state.vars.wave = 1
        orderTo(state, ['yan-qiao'], 'suiyang')
        say(state, narrative, 'scout', '谯郡', 'intel.sighting', { place: '谯郡', band: '一万至三万' }, 'mid', 1, true)
      }
      if (wave === 1 && (done >= 1 || day >= 14 + early) && day >= 8 + early) {
        state.vars.wave = 2
        orderTo(state, ['yan-siege'], 'suiyang')
        say(state, narrative, 'scout', '陈留', 'intel.sighting', { place: '陈留', band: '一万至三万' }, 'mid', 1, true)
      }
      if (wave === 2 && (done >= 2 || day >= 24 + early) && day >= 16 + early) {
        state.vars.wave = 3
        orderTo(state, ['yan-xu'], 'suiyang')
        say(state, narrative, 'scout', '亳州', 'intel.sighting', { place: '亳州', band: '一万至三万' }, 'mid', 1, true)
      }
      if (wave === 3 && (done >= 3 || day >= 36 + early) && day >= 28 + early) {
        state.vars.wave = 4
        orderTo(state, ['yan-yin'], 'suiyang')
        say(state, narrative, 'border', '陈留', 'suiyang.mass', {}, 'high', 0, true)
      }
    }
    // 东道：徐州兵不攻睢阳，而是插向临淮——江淮一线的真正风险在这里
    const east = state.vars.east ?? 0
    if (east === 0 && day >= 6) {
      state.vars.east = 1
      orderTo(state, ['yan-xuzhou'], 'pengcheng')
    } else if (east === 1 && day >= 11) {
      state.vars.east = 2
      orderTo(state, ['yan-xuzhou'], 'linhuai')
      say(state, narrative, 'scout', '彭城', 'politics.ring', { place: '临淮' }, 'mid', 1, true)
    }
    // 南霁云在临淮请师不获，数日后仍折返城中（史实：他突围求援，终未得师而还）
    if (state.vars.nanAway === 1 && day >= (state.vars.nanLeaveTick ?? 0) + 4) {
      state.vars.nanAway = 2
      orderTo(state, ['tang-nan'], 'suiyang')
    }
    if (state.vars.nanAway === 2) {
      const nan = army(state, 'tang-nan')
      if (nan && nan.pos.kind === 'city' && nan.pos.city === 'suiyang') state.vars.nanAway = 3
    }
    // 临淮若真的发兵（d5 改写线），援军自临淮赴睢阳
    if (state.vars.reliefOut === 1) {
      state.vars.reliefOut = 2
      orderTo(state, ['tang-linhuai'], 'suiyang')
      say(state, narrative, 'envoy', '临淮', 'suiyang.relief', {}, 'high', 0, true)
    }
    void campaign
  },

  onBattleResolved(state, campaign, battle, winner, narrative): void {
    // 睢阳城下的每一战都记一次「第几波」，aiTick 用它错开下一波
    if (battle.city === 'suiyang') {
      state.vars.battlesDone = (state.vars.battlesDone ?? 0) + 1
      if (winner !== 'attacker') withdraw(state, battle.attackerIds)
      if (winner === 'attacker') {
        // 城下失利：守军被压缩到内城，城守震动
        state.vars.cityShaken = (state.vars.cityShaken ?? 0) + 1
        say(state, narrative, 'court', '睢阳', 'suiyang.starving', {}, 'high', 1, true)
      }
    } else if (battle.city) {
      // 临淮等外围战：燕军攻不动就退回本镇，江淮一线因此得以维持
      if (winner !== 'attacker') withdraw(state, battle.attackerIds)
    }
    void campaign
  },

  onCityCaptured(state, campaign, city, by, narrative): void {
    if (by !== YAN) return
    if (city.id === 'suiyang') {
      fallCity(state, narrative, 'assault')
    } else if ((HUAI_CITIES as readonly string[]).includes(city.id)) {
      state.vars.jianghuai = 0
      say(state, narrative, 'court', city.name, 'suiyang.jianghuai', {}, 'high', 0, true)
    }
    void campaign
  },

  // 每一日：存粮、断粮减员、夜袭、南霁云归城、援军到位、城陷判定
  onTick(state, campaign, narrative): void {
    const city = state.cities.suiyang
    if (!city) return
    const held = city.owner === TANG
    const enemies = yanAt(state, 'suiyang')
    if (held) {
      state.vars.holdDays = Math.max(state.vars.holdDays ?? 0, state.tick)
      // 存粮：底耗 0.7 / 日；燕军压城再加 0.35；闭门死守省 0.1。
      // 难度不靠倍率表，而是落到「征发更急、围城更密」这一个动作上：hard/hell 粮耗更快、城陷更早。
      const drainAdj = state.difficulty === 'hell' ? 0.3 : state.difficulty === 'hard' ? 0.14 : 0
      let drain = 0.7 + drainAdj
      if (enemies > 0) drain += 0.35
      if (state.vars.holdTight === 1) drain -= 0.1
      state.vars.grain = (state.vars.grain ?? 30) - drain
      const grain = state.vars.grain
      if (grain < 8 && grain > 0 && state.tick % 4 === 0) {
        say(state, narrative, 'court', '睢阳', 'suiyang.grain', {}, 'mid', 1, false)
      }
      if (grain <= 0) {
        if (state.vars.starving === 0) {
          state.vars.starving = 1
          say(state, narrative, 'court', '睢阳', 'supply.empty', { army: '睢阳守军' }, 'high', 0, true)
        }
        for (const a of armiesOf(state, TANG)) {
          if (a.id === 'tang-linhuai') continue
          damageArmy(a, 0.005, state)
          a.morale = clamp(a.morale - 0.8, 5, 100)
          a.foodDays = Math.max(0, a.foodDays - 1)
        }
        if (state.tick % 3 === 0) say(state, narrative, 'court', '睢阳', 'suiyang.starving', {}, 'high', 1, false)
      }
      // 夜袭扰敌：每八日得粮若干，并折敌军一筹
      if (state.vars.nightRaid === 1 && state.tick % 8 === 0) {
        const raidGain = state.difficulty === 'hell' ? 0.8 : state.difficulty === 'hard' ? 1.2 : 1.6
        state.vars.grain = (state.vars.grain ?? 0) + raidGain
        const foe = armiesOf(state, YAN).find(a => a.pos.kind === 'city' && a.pos.city === 'suiyang')
        if (foe) {
          damageArmy(foe, 0.012, state)
          foe.morale = clamp(foe.morale - 1, 5, 100)
        }
        say(state, narrative, 'note', '睢阳', 'suiyang.nightraid', {}, 'mid', 0, false)
      }
      // 城陷：断粮三日以上，或燕军悉众压城（十万以上同至）
      if ((state.vars.grain ?? 30) <= -2 || enemies >= 60000) {
        fallCity(state, narrative, 'grain')
      }
    }
    // 江淮保全：临淮、泗州、楚州、扬州四州仍在唐手即为 1
    if (held || (state.vars.fallTick ?? -1) >= 0) {
      state.vars.jianghuai = huaiHeld(state) ? 1 : 0
    }
    // 援军到位：临淮兵抵睢阳，围解
    const lh = army(state, 'tang-linhuai')
    if (state.vars.reliefOut === 2 && lh && lh.pos.kind === 'city' && lh.pos.city === 'suiyang') {
      if (state.vars.reliefArrived !== 1) {
        state.vars.reliefArrived = 1
        say(state, narrative, 'border', '睢阳', 'suiyang.relief', {}, 'high', 0, true)
        addReport(state, 'envoy', '睢阳', '临淮援军至，燕军解围一面，城中士气复振。', 'high', 0, false)
      }
    }
    void campaign
  },

  checkEnd(state, campaign): void {
    if (state.over) return
    const city = state.cities.suiyang
    if (!city) return
    const fallTick = state.vars.fallTick ?? -1
    // 城陷之后给三日收束（后事节点在这一段里触发），再按江淮有无定结局
    if (fallTick >= 0) {
      if (state.tick >= fallTick + 3) {
        const heldHuai = huaiHeld(state)
        const hold = state.vars.holdDays ?? fallTick
        if (heldHuai && hold >= 30) end(state, 'strategic')
        else end(state, 'lost')
      }
      return
    }
    // 江淮四州有失：门户已开，两日后判定
    if (!huaiHeld(state)) {
      state.vars.huaiLost = (state.vars.huaiLost ?? 0) + 1
      if (state.vars.huaiLost >= 2) {
        end(state, 'lost')
        return
      }
    }
    if (state.vars.reliefArrived === 1) {
      end(state, 'relief')
      return
    }
    if (state.vars.surrender === 1) {
      end(state, 'lost')
      return
    }
    if (playerTroops(state) < 2000) {
      end(state, 'lost')
      return
    }
    // 守到江淮转运完成：城仍在唐手，江淮未失
    if (state.tick >= 50 && city.owner === TANG && huaiHeld(state)) {
      end(state, 'saved')
      return
    }
    if (state.tick >= 88) end(state, city.owner === TANG ? 'saved' : 'stalemate')
    void campaign
  },

  score(state, campaign): OpsScore {
    const hold = Math.min(60, state.vars.holdDays ?? 0)
    const heldHuai = huaiHeld(state)
    const yanLoss = state.casualties.yan ?? 0
    const savedTroops = armiesOf(state, TANG).reduce((s, a) => s + a.troops, 0)
    const recommended = state.choiceLog.filter(c => c.recommended).length
    const parts: ScorePart[] = [
      { key: 'hold', label: '守城时日', value: Math.round(clamp(hold / 50, 0, 1) * 24), max: 24, note: '坚守 ' + hold + ' 日' },
      { key: 'huai', label: '江淮保全', value: heldHuai ? 20 : 0, max: 20, note: heldHuai ? '江淮四州尚在' : '江淮有失' },
      { key: 'foe', label: '燕军折损', value: Math.round(clamp(yanLoss / 60000, 0, 1) * 16), max: 16, note: '约 ' + Math.round(yanLoss / 10000) + ' 万' },
      { key: 'save', label: '我军保存', value: Math.round(clamp(savedTroops / 18800, 0, 1) * 18), max: 18, note: '余 ' + (savedTroops / 1000).toFixed(1) + ' 千' },
      { key: 'ledger', label: '决断与节令', value: Math.round(clamp(recommended / 8, 0, 1) * 12), max: 12, note: '史实决断 ' + recommended + '/8' },
      { key: 'relief', label: '求援成效', value: state.vars.reliefArrived === 1 ? 10 : 0, max: 10, note: state.vars.reliefArrived === 1 ? '临淮援军已至' : '援军未至' },
    ]
    const raw = parts.reduce((s, p) => s + p.value, 0)
    const total = Math.min(100, Math.round(raw * campaign.difficulty[state.difficulty].scoreFactor))
    const grade: OpsScore['grade'] = total >= 75 ? 'S' : total >= 66 ? 'A' : total >= 54 ? 'B' : total >= 40 ? 'C' : 'D'
    const endings: Record<string, { title: string; text: string }> = {
      saved: { title: '睢阳得全', text: '城守不坠，江淮转输如故。以一城当大敌而终不陷，这是史实之外的结局。' },
      strategic: { title: '城陷而江淮全', text: '睢阳最终失守，守军余众突围南走；然江淮财赋一线始终未断，唐廷赖以支撑东南。城可失，江淮不可失。' },
      lost: { title: '江淮震动', text: '睢阳既失，江淮门户洞开，漕运与财赋皆受其扰。守土之责未尽，战局由此转入被动。' },
      relief: { title: '援军解围', text: '临淮发兵，援军抵睢阳城下，燕军解围而退。孤城获全，江淮一线得以保全。' },
      stalemate: { title: '相持不决', text: '两军相持至战役上限，城未下而援未至，战局悬而未决。' },
    }
    const ending = endings[state.endingId ?? 'strategic'] ?? endings.strategic
    const fallTick = state.vars.fallTick ?? -1
    const deviation = fallTick >= 0 && heldHuai
      ? '史实主线：睢阳坚守 ' + Math.round(state.vars.holdDays ?? 0) + ' 日而陷，江淮保全。'
      : fallTick >= 0
        ? '睢阳陷落且江淮有失，与史实主线存在偏差。'
        : heldHuai
          ? '睢阳未陷，与史实结局不同（改写成功）。'
          : '睢阳未陷而江淮有失，与史实不同。'
    return {
      grade, total, parts, endingId: state.endingId ?? 'strategic',
      endingTitle: ending.title, endingText: ending.text,
      deviation,
      highlights: [
        { label: '守城', value: Math.round(state.vars.holdDays ?? 0) + ' 日' },
        { label: '江淮', value: heldHuai ? '保全' : '有失' },
        { label: '城中存粮', value: Math.round(state.vars.grain ?? 0) + ' 日' },
        { label: '燕军折损', value: '约 ' + Math.round(yanLoss / 10000) + ' 万' },
        { label: '历时', value: state.tick + ' 日' },
      ],
      lines: dedupe(state.log).slice(-10),
    }
  },

  // 守城加成随守城日数上浮：打得越久，守军越熟城防，燕军越疲（史实：屡攻屡挫）
  powerMod(state, campaign, armyId, side): number {
    const a = state.armies[armyId]
    if (!a || a.removed) return 1
    const battle = a.inBattle ? state.battles.find(b => b.id === a.inBattle) : undefined
    const atSuiyang = battle?.city === 'suiyang' || (a.pos.kind === 'city' && a.pos.city === 'suiyang')
    if (a.faction === TANG) {
      if (atSuiyang && side === 'defender') return 1.6 + (state.vars.holdDays ?? 0) / 60
      if (armyId === 'tang-linhuai' && (state.vars.reliefOut ?? 0) >= 1) return 1.1
    }
    if (a.faction === YAN && atSuiyang && side === 'attacker') return 0.9
    void campaign
    return 1
  },

  hud(state, campaign): { pressureText: string; objectiveText: string; stageText: string } {
    const city = state.cities.suiyang
    const grain = Math.round(state.vars.grain ?? 30)
    const fallTick = state.vars.fallTick ?? -1
    const pressure = fallTick >= 0
      ? '城已陷，江淮待定'
      : yanAt(state, 'suiyang') > 0
        ? '燕军压城'
        : (state.vars.wave ?? 0) >= 1
          ? '燕军分波而至'
          : '燕军南下'
    const objective = city && city.owner === TANG ? '睢阳在我' : '睢阳已失'
    const stage = state.tick < 9 ? '初围' : state.tick < 24 ? '久攻' : state.tick < 38 ? '粮尽' : '城守将尽'
    void campaign
    return { pressureText: pressure + ' · 存粮 ' + grain, objectiveText: objective, stageText: stage }
  },
}

function dedupe(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) if (out[out.length - 1] !== line) out.push(line)
  return out
}
function end(state: OpsState, id: string): void { state.over = true; state.endingId = id }

export default rules
export { rules as suiyangRules }
