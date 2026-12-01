import type {
  OpsArmyState, OpsNarrative, OpsRules, OpsScore, OpsState, OpsTask, ScorePart, SourceId,
} from '@aiwar/sim'
import { armiesOf, addReport, clamp, damageArmy, recordCity, shortestRoute } from '@aiwar/sim'
import { NINGYUAN_CORPUS } from './corpus.js'

// ---------------- 通用小工具 ----------------
function army(state: OpsState, id: string): OpsArmyState | undefined { return state.armies[id] }
function v(state: OpsState, key: string, fallback = 0): number {
  const x = state.vars[key]
  return typeof x === 'number' ? x : fallback
}
function dist(state: OpsState, a: string, b: string): number { return shortestRoute(state.roads, a, b).length }
function at(state: OpsState, faction: string, city: string): boolean {
  return armiesOf(state, faction).some(a => a.pos.kind === 'city' && a.pos.city === city)
}
function troopsOf(state: OpsState, faction: string): number {
  return armiesOf(state, faction).reduce((s, a) => s + a.troops, 0)
}
function moveToward(state: OpsState, a: OpsArmyState, target: string, task: OpsTask = 'march'): void {
  if (task === 'march' && a.pos.kind === 'city' && a.pos.city === target) return
  a.order = { task, target, sinceTick: state.tick, arrived: false, waitTicks: 0 }
  a.route = []
}
function orderTo(state: OpsState, ids: readonly string[], target: string, task: OpsTask = 'march'): void {
  for (const id of ids) { const a = army(state, id); if (a && !a.removed) moveToward(state, a, target, task) }
}
function holdAll(state: OpsState, task: OpsTask = 'hold'): void {
  for (const a of armiesOf(state, state.playerFaction)) {
    if (a.removed) continue
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.to
    moveToward(state, a, here, task)
  }
}
function moraleOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) { const a = army(state, id); if (a && !a.removed) a.morale = clamp(a.morale + delta, 5, 100) }
}
function fatigueOf(state: OpsState, ids: readonly string[], delta: number): void {
  for (const id of ids) { const a = army(state, id); if (a && !a.removed) a.fatigue = clamp(a.fatigue + delta, 0, 100) }
}
function bump(state: OpsState, key: string, delta: number): void {
  state.vars[key] = clamp((state.vars[key] ?? 0) + delta, -999, 999)
}

// 本役的部队分组：宁远守军与炮队是「城头」那一组，后金五部是攻城那一组。
const NINGYUAN_GARRISON = ['ming-ningyuan', 'ming-cannon'] as const
const HOUJIN_ALL = ['hj-khan', 'hj-white', 'hj-yellow', 'hj-cav', 'hj-siege'] as const
/** 后金最后到手的总兵力（用来算折损比与评分基数） */
const HOUJIN_TOTAL = 80000

// ---------------- 语料 ----------------
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '')
}
/** 与 feishui 同构：先问 narrator，取不到再用本役语料兜底（单测里 narrator 不带本役语料）。 */
function sayLine(state: OpsState, narrative: OpsNarrative, kind: string, params: Record<string, string> = {}): string {
  const salt = state.narrativeSalt++
  const fromNarrator = narrative.line(kind, params, salt)
  if (fromNarrator) return fromNarrator
  const pool = NINGYUAN_CORPUS[kind]
  if (pool && pool.length > 0) {
    const picked = pool[Math.abs(salt) % pool.length] ?? pool[0] ?? ''
    return fill(picked, params)
  }
  return ''
}
function say(
  state: OpsState, narrative: OpsNarrative, source: SourceId, place: string, kind: string,
  params: Record<string, string> = {}, confidence: 'high' | 'mid' | 'low' = 'mid', delay = 0, important = true,
): void {
  const text = sayLine(state, narrative, kind, params) || (place + '方面有新的军情。')
  addReport(state, source, place, text, confidence, delay, important)
}

/** 确定性散列：同一 seed/tick 必得同一个数，保证回放与回归测试可复现 */
function roll(state: OpsState, salt: number): number {
  return ((Math.imul(state.seed ^ (state.tick * 2246822519) ^ salt, 3266489917) >>> 0) % 1000) / 1000
}

// ---------------- 规则 ----------------
const rules: OpsRules = {
  id: 'ningyuan-1626',

  opening(state, campaign, narrative): void {
    state.vars.cannon = 100
    state.vars.ice = 0
    state.vars.iceDay = 0
    state.vars.juehuaLost = 0
    state.vars.juehuaChecked = 0
    state.vars.relief = 0
    state.vars.khanHurt = 0
    state.vars.houjinRetreat = 0
    state.vars.retreatCause = 0
    state.vars.wall = 100
    say(state, narrative, 'court', '宁远', 'opening.situation', {}, 'high', 0, true)
    say(state, narrative, 'scout', '辽西', 'intel.sighting', { place: '广宁', band: '八至十万' }, 'mid', 1, true)
    addReport(state, 'note', '宁远', '关外诸城尽撤，宁远独守。城头红夷炮十一门已就位，粮料自觉华岛转运。', 'high', 0, false)
    holdAll(state)
    void campaign
  },

  triggerNode(state, campaign): string | null {
    const has = (id: string) => state.resolvedNodes.includes(id)
    const day = state.tick
    const ning = state.cities.ningyuan
    const battleHere = state.battles.some(b => b.city === 'ningyuan')
    if (!has('d1') && day >= 1) return 'd1'
    if (!has('d2') && has('d1') && day >= 3) return 'd2'
    if (!has('d3') && has('d2') && day >= 5) return 'd3'
    if (!has('d4') && has('d3') && (day >= 12 || battleHere || ning.besieged)) return 'd4'
    if (!has('d5') && has('d4') && (day >= 12 || v(state, 'ice') === 1)) return 'd5'
    if (!has('d6') && has('d5') && (day >= 15 || v(state, 'endPending') === 1)) return 'd6'
    if (!has('d7') && has('d6') && (v(state, 'endPending') === 1 || day >= 40)) return 'd7'
    void campaign
    return null
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    switch (nodeId) {
      // 坚壁清野：本役的第一次取舍。清野烧的是自己的粮储，换的是敌军就食无所。
      case 'd1': {
        state.flags.d1 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.scorched = 1
          state.cities.youtun.grain = 0
          state.cities.youtun.garrison = 200
          state.cities.ningyuan.garrison += 1200
          state.cities.ningyuan.grain += 8
          for (const a of armiesOf(state, 'ming')) a.foodDays = clamp(a.foodDays + 2, 0, 22)
          for (const id of HOUJIN_ALL) { const a = army(state, id); if (a && !a.removed) a.foodDays = clamp(a.foodDays - 2, 0, 22) }
          say(state, narrative, 'court', '右屯', 'ningyuan.scorch', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.splitYoutun = 1
          state.vars.cavDelay = 3
          const ning = army(state, 'ming-ningyuan')
          if (ning && !ning.removed) ning.troops = Math.max(3000, ning.troops - 2000)
          state.cities.youtun.garrison += 2000
          state.cities.youtun.grain = Math.max(10, state.cities.youtun.grain)
          say(state, narrative, 'court', '右屯', 'politics.ring', { place: '右屯' }, 'mid', 0, true)
        } else {
          state.vars.abandonNingyuan = 1
          orderTo(state, NINGYUAN_GARRISON, 'shanhaiguan', 'retreat')
          state.cities.ningyuan.garrison = 200
          moraleOf(state, NINGYUAN_GARRISON, -6)
          say(state, narrative, 'court', '山海关', 'ningyuan.hold', {}, 'mid', 0, true)
        }
        break
      }
      // 大凌河方向：收兵、弃子、还是把人调去守关？三种打法把「兵」与「时间」摆在对立面。
      case 'd2': {
        state.flags.d2 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.gatherFront = 1
          orderTo(state, ['ming-dalinghe'], 'ningyuan')
          state.cities.dalinghe.garrison = 200
          state.cities.xiaolinghe.garrison = 200
          moraleOf(state, NINGYUAN_GARRISON, 2)
          say(state, narrative, 'court', '大凌河', 'ningyuan.relief', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.holdFront = 1
          state.vars.cavDelay = 4
          const dl = army(state, 'ming-dalinghe')
          if (dl) { moveToward(state, dl, 'dalinghe', 'hold'); dl.morale = clamp(dl.morale + 4, 5, 100) }
          state.cities.dalinghe.garrison += 1500
          say(state, narrative, 'border', '大凌河', 'ningyuan.hold', {}, 'mid', 0, true)
        } else {
          state.vars.fallBack = 1
          orderTo(state, ['ming-dalinghe'], 'shanhaiguan')
          state.cities.dalinghe.garrison = 200
          state.cities.xiaolinghe.garrison = 200
          moraleOf(state, NINGYUAN_GARRISON, -1)
          say(state, narrative, 'court', '山海关', 'ningyuan.hold', {}, 'mid', 0, true)
        }
        break
      }
      // 炮位：这是本役的核心机制。城头四角射界交叉、炮身有墙，久战不坏；
      // 列炮于城外首日猛，但炮位没有遮护，天天都在折损。
      case 'd3': {
        state.flags.d3 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        const cur = v(state, 'cannon', 100)
        if (optionId === 'opt1') {
          state.vars.cannon = 100
          state.vars.cannonSetup = 1
          say(state, narrative, 'court', '宁远', 'ningyuan.cannon', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.cannon = clamp(cur - 15, 40, 100)
          state.vars.exposedCannon = 1
          say(state, narrative, 'border', '宁远', 'ningyuan.cannon', {}, 'high', 0, true)
        } else {
          state.vars.cannon = clamp(cur - 30, 40, 100)
          state.vars.reserveCannon = 1
          say(state, narrative, 'court', '宁远', 'ningyuan.wall', {}, 'mid', 0, true)
        }
        break
      }
      // 后金薄城：守、逆击、夜袭。守是唯一不吃亏的，但另外两条也不是纯输——
      // 逆击换后金士气，夜袭换后金疲劳，代价是本军折损与炮位失护。
      case 'd4': {
        state.flags.d4 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.holdWall = 1
          holdAll(state)
          moraleOf(state, NINGYUAN_GARRISON, 2)
          say(state, narrative, 'border', '宁远', 'ningyuan.hold', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.sortie = 1
          const ning = army(state, 'ming-ningyuan')
          if (ning && !ning.removed) { damageArmy(ning, 0.09, state); ning.morale = clamp(ning.morale + 4, 5, 100) }
          for (const id of HOUJIN_ALL) { const a = army(state, id); if (a && !a.removed) a.morale = clamp(a.morale - 2, 5, 100) }
          say(state, narrative, 'border', '宁远', 'battle.start', { place: '宁远' }, 'high', 0, true)
        } else {
          state.vars.nightRaid = 1
          for (const id of HOUJIN_ALL) { const a = army(state, id); if (a && !a.removed) { a.morale = clamp(a.morale - 5, 5, 100); a.fatigue = clamp(a.fatigue + 5, 0, 100) } }
          const ning = army(state, 'ming-ningyuan')
          if (ning && !ning.removed) damageArmy(ning, 0.03, state)
          fatigueOf(state, NINGYUAN_GARRISON, 8)
          say(state, narrative, 'scout', '宁远', 'ningyuan.cold', {}, 'mid', 1, true)
        }
        break
      }
      // 觉华岛：救是分兵，不救是断粮。这一节点决定「great」还能不能拿到。
      case 'd5': {
        state.flags.d5 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.juehuaOrder = 1
          say(state, narrative, 'court', '觉华岛', 'ningyuan.ice', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.saveJuehua = 1
          // 水师出海扫冰、护送粮船，但不入宁远城：救岛的代价就是城头少一支人。
          const shui = army(state, 'ming-juehua')
          if (shui && !shui.removed) { shui.troops = Math.max(800, shui.troops - 800); shui.morale = clamp(shui.morale + 3, 5, 100) }
          state.cities.juehuadao.garrison = Math.max(600, state.cities.juehuadao.garrison - 600)
          moraleOf(state, NINGYUAN_GARRISON, -1)
          say(state, narrative, 'court', '觉华岛', 'ningyuan.ice', {}, 'high', 0, true)
        } else {
          state.vars.iceChisel = 1
          state.cities.juehuadao.garrison += 500
          say(state, narrative, 'court', '觉华岛', 'ningyuan.cold', {}, 'mid', 0, true)
        }
        break
      }
      // 山海关援军：史实里援军始终没有到宁远城下。催是空等，不催是自守，请饷才是真的。
      case 'd6': {
        state.flags.d6 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.reliefOrder = 1
          orderTo(state, ['ming-shanhai'], 'zhonghousuo')
          say(state, narrative, 'envoy', '山海关', 'ningyuan.relief', {}, 'mid', 1, true)
        } else if (optionId === 'opt2') {
          state.vars.reliefOrder = 0
          state.cities.shanhaiguan.garrison += 2000
          moraleOf(state, NINGYUAN_GARRISON, 1)
          say(state, narrative, 'court', '宁远', 'ningyuan.hold', {}, 'mid', 0, true)
        } else {
          state.vars.grainOrder = 1
          state.cities.ningyuan.grain += 6
          for (const a of armiesOf(state, 'ming')) a.foodDays = clamp(a.foodDays + 2, 0, 22)
          say(state, narrative, 'envoy', '宁远', 'ningyuan.scorch', {}, 'mid', 1, true)
        }
        break
      }
      // 战后：修城、追击、请罪。追击是唯一能把「大捷」变成「假捷」的选项。
      case 'd7': {
        state.flags.d7 = optionId === 'opt1' ? 1 : optionId === 'opt2' ? 2 : 3
        if (optionId === 'opt1') {
          state.vars.repairWall = 1
          state.vars.cannon = clamp(v(state, 'cannon', 60) + 10, 0, 100)
          state.cities.ningyuan.garrison += 2000
          moraleOf(state, NINGYUAN_GARRISON, 3)
          say(state, narrative, 'court', '宁远', 'ningyuan.wall', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.pursue = 1
          orderTo(state, ['ming-ningyuan'], 'guangning', 'pursue')
          const ning = army(state, 'ming-ningyuan')
          if (ning && !ning.removed) damageArmy(ning, 0.02, state)
          fatigueOf(state, NINGYUAN_GARRISON, 6)
          say(state, narrative, 'border', '辽西', 'ningyuan.retreat', {}, 'mid', 0, true)
        } else {
          state.vars.pardon = 1
          moraleOf(state, NINGYUAN_GARRISON, -3)
          say(state, narrative, 'court', '宁远', 'ningyuan.hold', {}, 'mid', 0, true)
        }
        break
      }
      default:
        break
    }
    void campaign
  },

  aiTick(state, campaign, narrative): void {
    void campaign
    if (state.over) return
    // 1. 后金在广宁集结：白旗自牛庄、黄旗自辽阳，先并到广宁再西进。
    if (state.tick >= 1 && state.tick <= 5) {
      const white = army(state, 'hj-white')
      if (white && !white.removed) moveToward(state, white, 'guangning')
      const yellow = army(state, 'hj-yellow')
      if (yellow && !yellow.removed) moveToward(state, yellow, 'guangning')
      return
    }
    if (v(state, 'houjinRetreat') === 1) return
    // 2. 第六日自广宁发兵，广宁—宁远九天。主力三旗先动，骑兵与攻城兵在后——
    //    攻城兵要等云梯、楯车造齐，骑兵要等主力立住阵脚，这是史实里「后队继至」的样子。
    //    分兵守右屯或令大凌河死守时，后队还要再晚几天（cavDelay）。
    const cavDelay = v(state, 'cavDelay', 0)
    if (state.tick === 8) {
      for (const id of ['hj-khan', 'hj-white', 'hj-yellow'] as const) {
        const a = army(state, id)
        if (a && !a.removed) moveToward(state, a, 'ningyuan')
      }
      say(state, narrative, 'scout', '广宁', 'politics.ring', { place: '宁远' }, 'mid', 1, true)
    }
    if (v(state, 'cavSent') !== 1) {
      const khan = army(state, 'hj-khan')
      if (khan && !khan.removed && khan.pos.kind === 'city' && khan.pos.city === 'ningyuan') {
        if (v(state, 'khanArrive') === 0) state.vars.khanArrive = state.tick
        if (state.tick >= v(state, 'khanArrive') + 1 + cavDelay) {
          state.vars.cavSent = 1
          for (const id of ['hj-cav', 'hj-siege'] as const) {
            const a = army(state, id)
            if (a && !a.removed) moveToward(state, a, 'ningyuan')
          }
        }
      }
    }
    // 3. 兵临城下：到达宁远即转为攻城。
    for (const id of HOUJIN_ALL) {
      const a = army(state, id)
      if (!a || a.removed) continue
      if (a.pos.kind !== 'city' || a.pos.city !== 'ningyuan') continue
      if (!a.order || a.order.target !== 'ningyuan' || a.order.task !== 'assault') {
        a.order = { task: 'assault', target: 'ningyuan', sinceTick: state.tick, arrived: true, waitTicks: 0 }
      }
    }
    // 4. 后金若已拿下宁远，转向下一座城（关宁后路），压迫感要一直在。
    if (state.cities.ningyuan.owner === 'houjin' && !v(state, 'pressOn', 0)) {
      state.vars.pressOn = 1
      const main = army(state, 'hj-khan')
      if (main && !main.removed) moveToward(state, main, 'zhonghousuo')
    }
    // 5. 分兵守右屯：右屯若还在明军手里，后金就得分人去取。
    if (v(state, 'splitYoutun') === 1 && v(state, 'splitYoutunDone') !== 1 && state.tick >= 5) {
      const cav = army(state, 'hj-cav')
      if (cav && !cav.removed && state.cities.youtun.owner === 'ming' && cav.pos.kind === 'city' && cav.pos.city === 'youtun') {
        cav.order = { task: 'assault', target: 'youtun', sinceTick: state.tick, arrived: true, waitTicks: 0 }
        if (state.cities.youtun.garrison < 1200) state.vars.splitYoutunDone = 1
      }
    }
  },

  onTick(state, campaign, narrative): void {
    void campaign
    if (state.over) return
    const battle = state.battles.find(b => b.city === 'ningyuan')
    const cannon = v(state, 'cannon', 100)

    // 0. 大凌河弃子的代价：令其死守，后金就先吃这一路，再西向宁远。
    if (v(state, 'holdFront') === 1 && v(state, 'dalingheFell') !== 1 && state.tick >= 9) {
      state.vars.dalingheFell = 1
      const dl = army(state, 'ming-dalinghe')
      if (dl && !dl.removed) { damageArmy(dl, 0.6, state); dl.morale = clamp(dl.morale - 20, 5, 100) }
      const city = state.cities.dalinghe
      if (city.owner === 'ming') {
        city.owner = 'houjin'
        recordCity(state, { city: 'dalinghe', name: '大凌河', tick: state.tick + 1, from: 'ming', to: 'houjin', cause: 'assault' })
      }
      city.garrison = 800
      say(state, narrative, 'deserter', '大凌河', 'siege.fall', { city: '大凌河', side: '敌方' }, 'high', 1, true)
      addReport(state, 'note', '大凌河', '大凌河守军折损过半，余部退回宁远，城已不能守。', 'high', 1, true)
    }

    // 1. 炮位损耗：攻城日天天磨损；雪天更甚；外列炮没有遮护，折损加倍。
    if (battle) {
      let wear = 1.2
      if (v(state, 'exposedCannon') === 1) wear += 1
      if (state.weather === 'snow') wear += 0.6
      state.vars.cannon = clamp(cannon - wear, 5, 100)
      // 炮位的最低点单独记一笔：战后修城可以把炮位补回来，但结算看的是这一战到底用了多少炮。
      state.vars.cannonLow = Math.min(v(state, 'cannonLow', 100), state.vars.cannon)
    } else if (v(state, 'reserveCannon') === 1 || v(state, 'repairWall') === 1) {
      // 预备炮与修城时，炮位可以回装一点
      state.vars.cannon = clamp(cannon + 0.6, 0, 100)
    }

    // 2. 红夷炮击：守城战里唯一稳定削敌的手段，也是「后金汗受伤」的来路。
    if (battle) {
      const cannonNow = v(state, 'cannon', 0)
      const attackers = battle.attackerIds
        .map(id => army(state, id))
        .filter((a): a is OpsArmyState => !!a && !a.removed && a.faction === 'houjin')
      if (attackers.length > 0 && cannonNow > 0) {
        let mult = 1
        if (v(state, 'reserveCannon') === 1) mult = 0.55
        if (v(state, 'exposedCannon') === 1) mult = 1.2
        if (v(state, 'sortie') === 1) mult *= 0.6
        const hitRatio = (0.014 + (cannonNow / 100) * 0.034) * mult
        if (hitRatio > 0.004) {
          for (const a of attackers) damageArmy(a, hitRatio, state)
          for (const a of attackers) a.morale = clamp(a.morale - 1.2, 5, 100)
          bump(state, 'cannonShots', 1)
          if (state.tick % 4 === 0) say(state, narrative, 'border', '宁远', 'ningyuan.cannon', {}, 'high', 0, true)
        }
      }
      // 城墙被撞坏的提示（纯战报，不参与判定）
      if (state.tick % 6 === 0) say(state, narrative, 'border', '宁远', 'ningyuan.wall', {}, 'mid', 1, false)
    }

    // 3. 后金伤亡累积 → 「汗伤退兵」线。累计折损达 2.5 万（约全军的 31%）即休战。
    // 难度必须作用在「退兵门槛」上，而不能只落在情报里：宁远的四档此前只有情报与补给差异，
    // 结果 hist 与 hell 的退兵日几乎一样，回归出现难度倒挂（hist 66 < hell 71）。
    // hist 敌军更惜兵（门槛降低 25%，更早退）、hell 敌军更能忍（门槛抬高 40%）。
    const houjinLoss = state.casualties.houjin ?? 0
    const patience = state.difficulty === 'hist' ? 1.25
      : state.difficulty === 'normal' ? 1
        : state.difficulty === 'hard' ? 0.85 : 0.7
    state.vars.khanHurt = clamp(Math.round((houjinLoss / 46000) * patience * 100), 0, 100)
    if (v(state, 'khanHurt') >= 100 && v(state, 'houjinRetreat') !== 1) {
      // 汗伤之后不是当天就走：收营、裹伤、再攻两日，然后才解围。这三天是「胜势」的余味，
      // 城下正在交战时更不能拔营（会被守军追着打），要等这一场打完再走。
      if (v(state, 'retreatPending') === 0) state.vars.retreatPending = state.tick
      const waited = state.tick - v(state, 'retreatPending')
      if (battle || waited < 3) {
        if (waited === 0) say(state, narrative, 'envoy', '宁远', 'ningyuan.khan', {}, 'mid', 0, true)
        return
      }
      state.vars.houjinRetreat = 1
      state.vars.retreatCause = 1
      for (const id of HOUJIN_ALL) {
        const a = army(state, id)
        if (a && !a.removed) moveToward(state, a, 'guangning', 'retreat')
      }
      for (const a of armiesOf(state, 'ming')) a.morale = clamp(a.morale + 6, 5, 100)
      say(state, narrative, 'envoy', '宁远', 'ningyuan.khan', {}, 'high', 0, true)
      say(state, narrative, 'border', '宁远', 'ningyuan.retreat', {}, 'high', 1, true)
      addReport(state, 'note', '宁远', '后金军解围北去，城下弃械相枕。宁远守住了。', 'high', 1, true)
    }

    // 4. 海面结冰 → 觉华岛。冰一结，三千水师的舟楫就废了；后金可踏冰上岛。
    if (state.tick >= 12 && v(state, 'ice') !== 1) {
      state.vars.ice = 1
      state.vars.iceDay = state.tick
      say(state, narrative, 'scout', '觉华岛', 'ningyuan.ice', {}, 'high', 0, true)
    }
    if (v(state, 'ice') === 1 && v(state, 'juehuaChecked') !== 1) {
      const chisel = v(state, 'iceChisel') === 1
      const wait = chisel ? 5 : 2
      if (state.tick >= v(state, 'iceDay', 12) + wait) {
        state.vars.juehuaChecked = 1
        let lostChance = 0.85
        if (v(state, 'saveJuehua') === 1) lostChance = 0.3
        if (chisel) lostChance -= 0.25
        if (roll(state, 17) < lostChance) {
          state.vars.juehuaLost = 1
          const juehua = state.cities.juehuadao
          if (juehua.owner === 'ming') {
            juehua.owner = 'houjin'
            recordCity(state, { city: 'juehuadao', name: '觉华岛', tick: state.tick + 1, from: 'ming', to: 'houjin', cause: 'assault' })
          }
          juehua.garrison = 0
          const shui = army(state, 'ming-juehua')
          if (shui && !shui.removed) { damageArmy(shui, 0.3, state); shui.morale = clamp(shui.morale - 12, 5, 100) }
          state.cities.ningyuan.grain = Math.max(4, state.cities.ningyuan.grain - 24)
          for (const a of armiesOf(state, 'ming')) a.foodDays = clamp(a.foodDays - 4, 0, 22)
          moraleOf(state, NINGYUAN_GARRISON, -4)
          say(state, narrative, 'deserter', '觉华岛', 'ningyuan.juehua', {}, 'high', 0, true)
          addReport(state, 'note', '觉华岛', '觉华岛粮储尽焚，宁远城中只余月余之粮。', 'high', 1, true)
        } else {
          state.vars.juehuaSaved = 1
          moraleOf(state, ['ming-juehua'], 6)
          say(state, narrative, 'border', '觉华岛', 'ningyuan.ice', {}, 'mid', 1, true)
          addReport(state, 'note', '觉华岛', '水师乘冰未合之际载粮入岛，觉华岛守住了。', 'mid', 1, true)
        }
      }
    }

    // 5. 山海关援军：文书催得再急，军行也只到中后所、前屯，最后停在半路（史实如此）。
    if (v(state, 'reliefOrder') === 1) {
      state.vars.relief = clamp(v(state, 'relief') + 2.5, 0, 50)
      if (v(state, 'relief') >= 50 && v(state, 'reliefStuck') !== 1) {
        state.vars.reliefStuck = 1
        say(state, narrative, 'envoy', '前屯', 'ningyuan.relief', {}, 'mid', 1, true)
      }
      moraleOf(state, NINGYUAN_GARRISON, 0.3)
    } else if (v(state, 'grainOrder') === 1) {
      state.vars.relief = clamp(v(state, 'relief') + 1, 0, 50)
    }

    // 6. 久攻不下、粮尽自退（史实之外的第二条退兵线）：拖到四旬以后，敌军转输愈远，
    //    若其兵力已被削去三成以上，会自行收兵。这是 hold 与 stalemate 的分界。
    if (v(state, 'houjinRetreat') !== 1 && state.tick >= 42 && !battle) {
      const left = troopsOf(state, 'houjin')
      if (left < HOUJIN_TOTAL * 0.72) {
        state.vars.houjinRetreat = 1
        state.vars.retreatCause = 2
        for (const id of HOUJIN_ALL) {
          const a = army(state, id)
          if (a && !a.removed) moveToward(state, a, 'guangning', 'retreat')
        }
        say(state, narrative, 'scout', '宁远', 'ningyuan.retreat', {}, 'mid', 1, false)
      }
    }

    // 7. 天气与守军的日常：雪天炮药难引、天寒守军苦，纯战报与量纲修正。
    if (state.weather === 'snow' && state.tick % 7 === 0) {
      say(state, narrative, 'note', '宁远', 'ningyuan.cold', {}, 'low', 1, false)
    }
    // 8. 危急提示：城破在即或守军将尽时给一条明确的军情，别让玩家在结算页才发现。
    const garrison = state.cities.ningyuan.garrison
    if (v(state, 'lastWarn') !== 1 && garrison < state.cities.ningyuan.initialGarrison * 0.35) {
      state.vars.lastWarn = 1
      say(state, narrative, 'court', '宁远', 'ningyuan.wall', {}, 'high', 0, true)
    }
    void narrative
  },

  checkEnd(state, campaign): void {
    void campaign
    if (state.over) return
    const ning = state.cities.ningyuan
    if (ning.owner !== 'ming') { end(state, 'fall'); return }
    if (troopsOf(state, 'ming') < 6000) { end(state, 'rout'); return }
    const pending = pendingEnding(state)
    if (!pending) return
    // 终局前必须把 d7 问完：善后节点的意义就在「仗打完了再做决断」。
    if (!state.resolvedNodes.includes('d7')) {
      state.vars.endPending = 1
      return
    }
    end(state, pending)
  },

  score(state, campaign): OpsScore {
    const initialNingyuan = campaign.armies
      .filter(a => a.city === 'ningyuan' && a.faction === state.playerFaction)
      .reduce((s, a) => s + a.troops, 0)
    const ningNow = NINGYUAN_GARRISON.reduce((s, id) => {
      const a = state.armies[id]
      return s + (a && !a.removed ? a.troops : 0)
    }, 0)
    const houjinLoss = state.casualties.houjin ?? 0
    const cannonNow = v(state, 'cannon', 60)
    const cannon = v(state, 'cannonLow', cannonNow)
    const relief = v(state, 'relief', 0)
    const grain = state.cities.ningyuan.grain
    const ending = state.endingId ?? 'stalemate'
    const objective = ending === 'great' ? 30 : ending === 'victory' ? 26
      : ending === 'hold' ? 22 : ending === 'stalemate' ? 18 : ending === 'rout' ? 2 : 0
    const parts: ScorePart[] = [
      {
        key: 'objective', label: '战役目标', value: objective, max: 30,
        note: ending === 'great' ? '宁远却敌，觉华岛保全' : ending === 'victory' ? '宁远却敌'
          : ending === 'hold' ? '城未破而觉华岛失' : ending === 'fall' ? '宁远失守' : ending === 'rout' ? '守军溃散' : '相持至役终',
      },
      {
        key: 'enemy', label: '后金折损', value: Math.round(clamp(houjinLoss / 52000, 0, 1) * 20), max: 20,
        note: '约 ' + Math.round(houjinLoss / 1000) + ' 千',
      },
      {
        key: 'saved', label: '守军保存', value: Math.round(clamp(initialNingyuan > 0 ? ningNow / initialNingyuan : 0, 0, 1) * 15), max: 15,
        note: '存 ' + Math.round(initialNingyuan > 0 ? (ningNow / initialNingyuan) * 100 : 0) + '%',
      },
      { key: 'cannon', label: '炮位完好', value: Math.round(clamp(cannon, 0, 100) / 100 * 10), max: 10, note: '战至最低 ' + Math.round(cannon) + '%，现存 ' + Math.round(cannonNow) + '%' },
      { key: 'juehua', label: '觉华粮储', value: v(state, 'juehuaLost') === 1 ? 0 : 10, max: 10, note: v(state, 'juehuaLost') === 1 ? '被焚' : '保全' },
      {
        key: 'support', label: '援军与粮秣', value: Math.round(clamp(relief / 50, 0, 1) * 4 + (grain >= 20 ? 4 : grain / 5)), max: 8,
        note: '援军行至 ' + Math.round(relief) + '% · 存粮 ' + Math.round(grain),
      },
    ]
    const raw = parts.reduce((s, p) => s + p.value, 0)
    const total = Math.min(100, Math.round(raw * campaign.difficulty[state.difficulty].scoreFactor))
    const grade: OpsScore['grade'] = total >= 75 ? 'S' : total >= 66 ? 'A' : total >= 54 ? 'B' : total >= 40 ? 'C' : 'D'
    const endings: Record<string, { title: string; text: string }> = {
      victory: { title: '宁远却敌', text: '后金军解围北去，宁远孤城未破。关外从此有城可守，关宁防线由这一战立住。' },
      great: { title: '宁远大捷', text: '后金军退，觉华岛粮储亦得保全。城未破、粮未绝，这一战赢得了体面。' },
      hold: { title: '孤城相持', text: '宁远未破，然觉华岛粮储已失，守军只能困守孤城。战事在漫长的对峙中收束。' },
      fall: { title: '宁远失守', text: '城被攻破，关外再无据点。后金军可直叩山海关。' },
      rout: { title: '守军溃散', text: '守军折损过重，不能复守。宁远虽在，兵已不成军。' },
      stalemate: { title: '相持', text: '两军相持，攻者不能下，守者不能出。战役在漫长的对峙中结束。' },
    }
    const end = endings[ending] ?? endings.stalemate
    const deviation = ending === 'great' || ending === 'victory'
      ? '后金久攻宁远不下、伤亡日增而退，与史实主线一致。'
      : ending === 'hold'
        ? '宁远守住了，但觉华岛粮储被焚——史实里这一笔也一样惨痛。'
        : ending === 'fall'
          ? '宁远陷落，与史实相反：这一战本来是要守住的。'
          : '战事未能打出史实里的结局。'
    return {
      grade, total, parts, endingId: ending,
      endingTitle: end.title, endingText: end.text,
      deviation,
      highlights: [
        { label: '炮位', value: Math.round(cannon) + '%' },
        { label: '后金折损', value: '约 ' + Math.round(houjinLoss / 1000) + ' 千' },
        { label: '觉华岛', value: v(state, 'juehuaLost') === 1 ? '失' : '保全' },
        { label: '历时', value: state.tick + ' 日' },
      ],
      lines: dedupe(state.log).slice(-10),
    }
  },

  powerMod(state, campaign, armyId, side): number {
    void campaign
    const a = state.armies[armyId]
    if (!a || a.removed) return 1
    // 只在宁远城下的攻守战里加成：别的城（大凌河、前屯）不享受这套城防与炮位。
    const battle = state.battles.find(b => b.city === 'ningyuan' && (b.attackerIds.includes(armyId) || b.defenderIds.includes(armyId)))
    if (!battle) return 1
    if (a.faction === 'ming' && side === 'defender') {
      // 明军守宁远：城防 ×2.2，炮位满载再乘至 ×4.0。这是本役「以少守多」的全部根据。
      return 2.6 + (clamp(v(state, 'cannon', 100), 0, 100) / 100) * 1.8
    }
    if (a.faction === 'houjin' && side === 'attacker') {
      // 后金不善攻坚：攻城战力打八五折（野战不给折扣）。
      return 0.85
    }
    return 1
  },

  hud(state, campaign): { pressureText: string; objectiveText: string; stageText: string } {
    void campaign
    const ning = state.cities.ningyuan
    const cannon = Math.round(v(state, 'cannon', 100))
    const pressure = v(state, 'houjinRetreat') === 1 ? '后金已退'
      : v(state, 'khanHurt', 0) >= 100 ? '敌军将退'
        : state.battles.some(b => b.city === 'ningyuan') ? '城下激战'
          : state.tick >= 4 ? '后金西进' : '敌未至'
    const objective = ning.owner !== 'ming' ? '宁远已失'
      : v(state, 'juehuaLost') === 1 ? '宁远在我 · 觉华岛失'
        : '宁远在我'
    const stage = state.tick < 12 ? '清野与布防' : state.tick < 20 ? '攻城' : state.tick < 34 ? '相持' : '善后'
    return { pressureText: pressure + ' · 炮位 ' + cannon + '%', objectiveText: objective, stageText: stage }
  },
}

function pendingEnding(state: OpsState): string | null {
  const cause = state.vars.retreatCause ?? 0
  const lossRatio = (state.casualties.houjin ?? 0) / HOUJIN_TOTAL
  if (cause === 1) {
    // 大捷的门槛：击退后金，且觉华岛粮储保全、敌军折损足够重。
    if ((state.vars.juehuaLost ?? 0) === 0 && lossRatio >= 0.28) return 'great'
    return 'victory'
  }
  if (cause === 2) return (state.vars.juehuaLost ?? 0) === 1 ? 'hold' : 'stalemate'
  if (state.tick >= 46) return (state.vars.juehuaLost ?? 0) === 1 ? 'hold' : 'stalemate'
  return null
}

function dedupe(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) if (out[out.length - 1] !== line) out.push(line)
  return out
}
function end(state: OpsState, id: string): void { state.over = true; state.endingId = id }

export default rules
export { rules as ningyuanRules }
