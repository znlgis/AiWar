import type {
  OpsCampaign, OpsNarrative, OpsRules, OpsScore, OpsState, OpsArmyState, ScorePart, SourceId,
} from '@aiwar/sim'
import { armiesAt, armiesOf, addReport, clamp, damageArmy, pacedDay } from '@aiwar/sim'
import { makeOpsNarrator } from '../narrator.js'
import { CHANGPING_CORPUS } from './corpus.js'
import { armyById as army, dedupeLines as dedupe, endState as end, endingOf, gradeOf, hasNode, holdAt, saySoft } from '../kit.js'

// packs.ts 给所有 ops 战役发的是同一条通用 narrator；本役语料有七八十条，若全走通用池
// 等于白写。这里在 rules 内部再包一层，本文件与决策回执一律带长平口吻。
const voiced = makeOpsNarrator(CHANGPING_CORPUS)

// 节点日程：d1—d8 严格顺序，天数只是兜底。催战压力可提前触发 d3（庙堂不容久持），
// 粮道断可提前触发 d5，被围可提前触发 d6——这三条正是本役的机制。
const DAYS: Record<string, number> = { d1: 3, d2: 7, d3: 12, d4: 16, d5: 20, d6: 25, d7: 31, d8: 37 }
const ZHAO_FIELD = ['zhao-main', 'zhao-lianpo', 'zhao-bianqi', 'zhao-grain']
const QIN_FIELD = ['qin-main', 'qin-wanghe', 'qin-yewang', 'qin-hedong', 'qin-qibing', 'qin-qi']
const ZHAO_INITIAL = 420000
// 秦军试探进攻的日子：每隔八日一次，撞在壁垒上，双方都有折损
const PROBE_DAYS = [14, 22, 30, 38]
// 本役上限：九十日之内必须能收束
const HARD_LIMIT = 62

function alive(a: OpsArmyState | undefined): a is OpsArmyState { return !!a && !a.removed && a.troops > 0 }
function zhaoAt(state: OpsState, city: string): boolean { return armiesAt(state, city, 'zhao').length > 0 }
function qinAt(state: OpsState, city: string): boolean { return armiesAt(state, city, 'qin').length > 0 }
function moveToward(state: OpsState, a: OpsArmyState, target: string): void {
  if (a.pos.kind === 'city' && a.pos.city === target) {
    a.order = { task: 'hold', sinceTick: state.tick, arrived: true, waitTicks: 0 }
    a.route = []
    return
  }
  a.order = { task: 'march', target, sinceTick: state.tick, arrived: false, waitTicks: 0 }
  a.route = []
}
/** 战报统一走带语料的 narrator；没注册的 key 落回「某方面有新的军情」兜底，不会出现空行 */
function report(
  state: OpsState, source: SourceId, place: string, key: string,
  params: Record<string, string> = {}, important = true, delay = 0,
): void {
  saySoft(state, voiced, CHANGPING_CORPUS, source, place, key, params, important ? 'high' : 'mid', delay, important)
}
/** 军报式短句：不参与语料抽取，写死也要能读 */
function line(
  state: OpsState, source: SourceId, place: string, text: string,
  confidence: 'high' | 'mid' | 'low' = 'mid', delay = 0, important = false,
): void {
  addReport(state, source, place, text, confidence, delay, important)
}

// ---------- 战役特色机制 ----------

/**
 * courtPressure：赵廷催战压力。
 * 逐日 +1；凡持重不出者（d2 opt2 / d3 opt2 / d4 opt3）再 +0.5。到 12 遣使责问，
 * 到 24 夺一枚军令牌并折全军士气——「守着不打」不是免费的。
 */
function courtTick(state: OpsState): void {
  const holding = state.flags.fortify === 1 || state.flags.holdStill === 1 || state.flags.lianpoStays === 1
  state.vars.courtPressure = (state.vars.courtPressure ?? 0) + 1 + (holding ? 0.5 : 0)
  if ((state.vars.courtPressure ?? 0) >= 12 && state.flags.courtForced !== 1) {
    state.flags.courtForced = 1
    report(state, 'court', '长平', 'changping.court', {}, true, 0)
  }
  if ((state.vars.courtPressure ?? 0) >= 24 && state.flags.courtAgain !== 1) {
    state.flags.courtAgain = 1
    state.tokens = clamp(state.tokens - 1, 0, 3)
    for (const a of armiesOf(state, 'zhao')) a.morale = clamp(a.morale - 4, 5, 100)
    line(state, 'court', '邯郸', '赵廷再遣使责战，夺军前符节一枚；军中闻之，士气为之一挫。', 'high', 1, true)
  }
}

/**
 * grainLine：赵军粮道（邯郸—武安—端氏—长平）。
 * 秦奇兵到端氏、丹河或武安即断；断后长平、丹河的赵军逐日减粮、士气下沉。
 * 赵军若同时据端氏、丹河且无秦军，可以夺回——但那时通常已经晚了。
 */
function grainTick(state: OpsState): void {
  const cutDay = state.vars.grainCutDay ?? 0
  const qibing = army(state, 'qin-qibing')
  const qibingOnLine = alive(qibing) && qibing.pos.kind === 'city'
    && (qibing.pos.city === 'duanshi' || qibing.pos.city === 'danhe' || qibing.pos.city === 'wuan')
  const grain = state.vars.grainLine ?? 1
  if (grain === 1) {
    if ((cutDay > 0 && state.tick >= cutDay) || qibingOnLine) {
      state.vars.grainLine = 0
      state.vars.grainCutTick = state.tick
      report(state, 'scout', '端氏', 'changping.grainline', {}, true, 0)
      const train = army(state, 'zhao-grain')
      if (alive(train)) {
        damageArmy(train, 0.22, state)
        train.morale = clamp(train.morale - 8, 5, 100)
        train.foodDays = clamp(train.foodDays - 4, 0, 30)
      }
      // 护粮之兵若已分遣（d5 opt1），路上有一场小胜，但粮道终究不保
      if (state.flags.splitGrain === 1) {
        const qb = army(state, 'qin-qibing')
        if (alive(qb)) { damageArmy(qb, 0.2, state); qb.morale = clamp(qb.morale - 6, 5, 100) }
        line(state, 'deserter', '端氏道', '护粮之兵与秦奇兵战于端氏道，颇有斩获；然秦军游骑四出，粮车终不得过。', 'mid', 1, true)
      }
    } else {
      state.vars.grainOkDays = (state.vars.grainOkDays ?? 0) + 1
    }
  } else {
    const restored = state.cities.duanshi?.owner === 'zhao' && state.cities.danhe?.owner === 'zhao'
      && zhaoAt(state, 'duanshi') && zhaoAt(state, 'danhe') && !qinAt(state, 'duanshi') && !qinAt(state, 'danhe')
    if (restored) {
      state.vars.grainLine = 1
      state.vars.grainCutDay = 0
      line(state, 'court', '端氏', '端氏道复通，粮车渐至，军中始有食。', 'high', 1, true)
    }
  }
  if ((state.vars.grainLine ?? 1) === 0) {
    for (const id of ZHAO_FIELD) {
      const a = army(state, id)
      if (!alive(a) || a.pos.kind !== 'city') continue
      if (a.pos.city === 'changping' || a.pos.city === 'danhe' || a.pos.city === 'guanglang') {
        const fortified = state.flags.fortify === 1 || state.flags.holdWait === 1 || state.flags.lianpoStays === 1
        a.foodDays = clamp(a.foodDays - (fortified ? 2 : 3.5), 0, 24)
        a.morale = clamp(a.morale - 0.4, 5, 100)
      }
    }
    for (const id of ['changping', 'danhe']) {
      const c = state.cities[id]
      if (c) c.grain = Math.max(0, c.grain - 0.8)
    }
  }
}

/**
 * encircled：秦军据端氏、丹河、光狼城即合围。
 * 合围之后赵军士气逐日下滑、断粮加速、撤退令一律作废——只能突围或待援。
 */
function encircleTick(state: OpsState): void {
  const holds = (city: string): boolean => state.cities[city]?.owner === 'qin' || qinAt(state, city)
  if ((state.vars.encircled ?? 0) !== 1 && (state.vars.grainLine ?? 1) === 0
    && holds('duanshi') && holds('danhe') && (holds('guanglang') || holds('wuan'))) {
    state.vars.encircled = 1
    report(state, 'scout', '长平', 'changping.encircle', {}, true, 1)
  }
  if ((state.vars.encircled ?? 0) !== 1) return
  for (const id of ZHAO_FIELD) {
    const a = army(state, id)
    if (!alive(a)) continue
    a.morale = clamp(a.morale - 1.5, 5, 100)
    if ((state.vars.grainLine ?? 1) === 0) {
      a.foodDays = clamp(a.foodDays - 2, 0, 24)
      // 断粮且被围：部众日散（围困本身就在减员，不必等到解甲）
      if (a.foodDays <= 0) damageArmy(a, 0.012, state)
    }
    if (a.order?.task === 'retreat') {
      a.order = { task: 'hold', sinceTick: state.tick, arrived: true, waitTicks: 0 }
      report(state, 'court', '长平', 'order.blocked', { army: a.name, reason: '四面皆敌，退路已绝' }, true, 0)
    }
  }
}

/**
 * holdScore：持重防守的累计值（长平在赵手，且有赵军据守，每日累积；持重路线累积更快）。
 * 它既是 score() 里「守住长平」的分项依据，也让 powerMod 的壁垒加成随守备时间增长。
 */
function holdTick(state: OpsState): void {
  const cp = state.cities.changping
  if (cp && cp.owner === 'zhao' && zhaoAt(state, 'changping')) {
    state.vars.heldDays = (state.vars.heldDays ?? 0) + 1
    const holding = state.flags.fortify === 1 || state.flags.holdStill === 1 || state.flags.lianpoStays === 1
    state.vars.holdScore = (state.vars.holdScore ?? 0) + (holding ? 1 : 0.5)
  }
  if (state.cities.danhe?.owner === 'zhao') state.vars.holdScore = (state.vars.holdScore ?? 0) + 0.3
}

/** 秦军转输与疾疫：远来者先困。qinGrain 归零则秦军不能久持，「守到秦军粮尽」才有依据。 */
function qinTick(state: OpsState): void {
  if (state.tick >= 12 && state.tick % 2 === 0) {
    state.vars.qinGrain = clamp((state.vars.qinGrain ?? 20) - 1.2, 0, 100)
  }
  if ((state.vars.qinGrain ?? 20) <= 0 && state.flags.qinStarved !== 1) {
    state.flags.qinStarved = 1
    report(state, 'deserter', '野王', 'changping.sick', {}, true, 1)
    for (const id of ['qin-main', 'qin-wanghe']) {
      const a = army(state, id)
      if (alive(a)) a.morale = clamp(a.morale - 6, 5, 100)
    }
  }
  if (state.tick >= 14 && state.tick % 2 === 0) {
    for (const id of QIN_FIELD) {
      const a = army(state, id)
      if (!alive(a)) continue
      damageArmy(a, 0.0015, state)
      a.morale = clamp(a.morale - 0.12, 5, 100)
    }
  }
}

/** 剧本层面的事件：初战、试探、合围、援军、全军解甲。每日检查一次，各只触发一次。 */
function scriptTick(state: OpsState, campaign: OpsCampaign): void {
  // 1) d2 前出决战的后果：初战不利
  if (state.flags.firstBattle === 1 && state.flags.evFirst !== 1 && state.tick >= 9) {
    state.flags.evFirst = 1
    const lead = alive(army(state, 'zhao-lianpo')) ? army(state, 'zhao-lianpo')! : (alive(army(state, 'zhao-main')) ? army(state, 'zhao-main')! : null)
    if (lead) {
      damageArmy(lead, 0.1, state)
      lead.morale = clamp(lead.morale - 8, 5, 100)
      moveToward(state, lead, 'changping')
    }
    const w = army(state, 'qin-wanghe')
    if (alive(w)) w.morale = clamp(w.morale + 5, 5, 100)
    report(state, 'border', '丹水', 'changping.firstbattle', {}, true, 1)
  }

  // 2) 秦军试探：每八日一次，撞壁垒
  if (PROBE_DAYS.includes(state.tick) && (state.vars.lastProbe ?? 0) !== state.tick) {
    state.vars.lastProbe = state.tick
    const defender = alive(army(state, 'zhao-lianpo')) ? army(state, 'zhao-lianpo')! : (alive(army(state, 'zhao-main')) ? army(state, 'zhao-main')! : null)
    if (defender && defender.pos.kind === 'city' && (defender.pos.city === 'changping' || defender.pos.city === 'danhe')) {
      damageArmy(defender, 0.035, state)
      defender.morale = clamp(defender.morale - 2, 5, 100)
      for (const id of ['qin-wanghe', 'qin-main']) {
        const a = army(state, id)
        if (!alive(a)) continue
        damageArmy(a, 0.02, state)
        a.morale = clamp(a.morale - 1, 5, 100)
      }
      report(state, 'border', '长平', 'battle.draw', { place: '长平' }, false, 0)
      line(state, 'border', '长平', '秦军攻长平壁垒，赵军凭壁拒之，杀伤相当。', 'mid', 0, false)
    }
  }

  // 3) 合围：粮道既断，秦军收口
  if ((state.vars.grainLine ?? 1) === 0 && state.tick >= 24 && state.flags.evSurround !== 1
    && (state.flags.chase === 1 || state.flags.breakout4 === 1)) {
    state.flags.evSurround = 1
    for (const id of ['danhe', 'guanglang', 'duanshi']) {
      const c = state.cities[id]
      if (!c || c.owner === 'qin') continue
      c.owner = 'qin'
      c.garrison = Math.max(600, Math.round(c.garrison * 0.4))
    }
    state.vars.encircled = 1
    report(state, 'scout', '长平', 'changping.encircle', {}, true, 1)
  }

  // 4) 关东诸侯之援
  if (state.flags.reliefAsked === 1 && state.flags.reliefArrived !== 1) {
    const eta = (state.vars.reliefEta ?? 20) - 1
    state.vars.reliefEta = eta
    if (eta <= 0) {
      state.flags.reliefArrived = 1
      for (const id of ['qin-hedong', 'qin-yewang']) {
        const a = army(state, id)
        if (alive(a)) moveToward(state, a, 'xingyang')
      }
      const qm = army(state, 'qin-main')
      if (alive(qm)) qm.morale = clamp(qm.morale - 6, 5, 100)
      report(state, 'envoy', '荥阳', 'changping.relief', {}, true, 1)
    }
  }

  // 5) 史实主线：断粮既久，全军解甲，不复成军
  if (state.flags.surrender === 1 && state.flags.evEnd !== 1 && state.tick >= pacedDay(state, campaign, 46)) {
    state.flags.evEnd = 1
    for (const id of ['zhao-main', 'zhao-lianpo']) {
      const a = army(state, id)
      if (!alive(a)) continue
      const lost = a.troops
      state.casualties[a.faction] = (state.casualties[a.faction] ?? 0) + lost
      a.removed = true
      a.troops = 0
      a.inBattle = null
    }
    report(state, 'deserter', '长平', 'changping.surrender', {}, true, 1)
    line(state, 'deserter', '长平', '赵军既解甲，部众离散，不复成军。长平之众遂尽。', 'high', 1, true)
  }

  // 6) 军中绝粮的告急：只在粮道断、且主力已困时报一次
  if ((state.vars.grainLine ?? 1) === 0 && state.flags.evStarve !== 1 && state.tick >= 30) {
    state.flags.evStarve = 1
    const main = army(state, 'zhao-main')
    if (alive(main)) report(state, 'court', '长平', 'supply.empty', { army: main.name }, true, 1)
  }
}

// ---------- 节点排程 ----------
function nextNode(state: OpsState): string | null {
  const day = state.tick
  const pressure = state.vars.courtPressure ?? 0
  if (!hasNode(state, 'd1') && day >= DAYS.d1!) return 'd1'
  if (!hasNode(state, 'd2') && hasNode(state, 'd1') && day >= DAYS.d2!) return 'd2'
  if (!hasNode(state, 'd3') && hasNode(state, 'd2') && (day >= DAYS.d3! || pressure >= 12)) return 'd3'
  if (!hasNode(state, 'd4') && hasNode(state, 'd3') && day >= DAYS.d4!) return 'd4'
  if (!hasNode(state, 'd5') && hasNode(state, 'd4') && (day >= DAYS.d5! || (state.vars.grainLine ?? 1) === 0)) return 'd5'
  if (!hasNode(state, 'd6') && hasNode(state, 'd5') && (day >= DAYS.d6! || (state.vars.encircled ?? 0) === 1)) return 'd6'
  const main = army(state, 'zhao-main')
  if (!hasNode(state, 'd7') && hasNode(state, 'd6') && (day >= DAYS.d7! || (alive(main) && main.foodDays <= 2) || (state.vars.encircled ?? 0) === 1 && day >= 28)) return 'd7'
  if (!hasNode(state, 'd8') && hasNode(state, 'd7') && day >= DAYS.d8!) return 'd8'
  return null
}

const rules: OpsRules = {
  id: 'changping-260bc',

  opening(state, campaign, narrative): void {
    void campaign
    void narrative
    // 变量先落位：applyDecision 在任意局面下都要安全，opening 之外也可能被单测直接调用
    state.vars.grainLine = 1
    state.vars.courtPressure = 0
    state.vars.qinGrain = 20
    state.vars.heldDays = 0
    state.vars.holdScore = 0
    state.vars.encircled = 0
    state.vars.grainOkDays = 0
    state.vars.reliefEta = 0
    state.vars.grainCutDay = 0
    report(state, 'court', '邯郸', 'opening.situation', {}, true, 0)
    line(state, 'court', '邯郸', '秦取韩之野王，上党道绝；上党守臣以十七城降赵。赵受其地，遣军入上党，军于长平。', 'high', 0, true)
    line(state, 'scout', '长平', '情报：秦军自咸阳、安邑东出，前军已至野王；其奇兵所在不明。号称数十万，实数不详。', 'mid', 1, true)
    line(state, 'envoy', '邯郸', '赵廷以廉颇为将，前军十二万先入长平，主力二十三万屯邯郸，边骑三万在晋阳，粮队四万在武安。', 'high', 0, false)
  },

  triggerNode(state, campaign): string | null {
    void campaign
    return nextNode(state)
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    void campaign
    void narrative
    const main = army(state, 'zhao-main')
    const lianpo = army(state, 'zhao-lianpo')
    const grain = army(state, 'zhao-grain')
    const bianqi = army(state, 'zhao-bianqi')
    switch (nodeId) {
      case 'd1':
        if (optionId === 'opt1') {
          // 史实：受上党之地，遣前军入长平
          state.flags.receiveLand = 1
          if (alive(lianpo)) { holdAt(state, lianpo); lianpo.morale = clamp(lianpo.morale + 4, 5, 100) }
          line(state, 'court', '邯郸', '受上党十七城，遣前军入长平，据丹河之险。赵廷以廉颇为将。', 'high', 0, true)
          report(state, 'envoy', '上党', 'politics.ferry', { place: '丹水' }, false, 1)
        } else if (optionId === 'opt2') {
          // 拒不纳降：上党仍属韩，赵军退保武安、邯郸
          state.flags.refuseLand = 1
          for (const id of ['changzi', 'changping', 'danhe', 'duanshi', 'guanglang']) {
            const c = state.cities[id]
            if (c) c.owner = 'han'
          }
          if (alive(lianpo)) { moveToward(state, lianpo, 'wuan'); lianpo.morale = clamp(lianpo.morale - 5, 5, 100) }
          state.vars.courtPressure = (state.vars.courtPressure ?? 0) + 4
          line(state, 'court', '邯郸', '赵不受上党，上党仍属于韩。赵军退保武安、邯郸，丹河之险拱手让人。', 'high', 1, true)
        } else {
          // 受地而只遣偏师：名受实不重兵
          state.flags.halfGarrison = 1
          if (alive(lianpo)) lianpo.troops = 70000
          const cp = state.cities.changping
          if (cp) cp.garrison = cp.garrison + 8000
          state.vars.courtPressure = (state.vars.courtPressure ?? 0) + 2
          line(state, 'court', '邯郸', '受上党之地而不重兵，前军止七万；长平增戍卒，然不足以当秦军之众。', 'mid', 1, true)
        }
        break
      case 'd2':
        if (optionId === 'opt1') {
          // 史实：前出决战，初战不利
          state.flags.firstBattle = 1
          if (alive(lianpo)) { moveToward(state, lianpo, 'danhe'); lianpo.morale = clamp(lianpo.morale + 3, 5, 100) }
          line(state, 'court', '丹水', '前军出丹水，与秦军决战。诸将请乘其初至击之。', 'high', 0, true)
        } else if (optionId === 'opt2') {
          // 深沟高垒：持重
          state.flags.fortify = 1
          if (alive(lianpo)) holdAt(state, lianpo)
          const cp = state.cities.changping
          if (cp) { cp.garrison = cp.garrison + 6000; cp.grain = cp.grain + 10 }
          state.vars.holdScore = (state.vars.holdScore ?? 0) + 2
          line(state, 'court', '长平', '深沟高垒，坚壁不出。壁垒自长平连于丹河，转输续至。', 'high', 0, true)
          if (alive(lianpo)) report(state, 'court', '长平', 'changping.fortify', {}, true, 1)
        } else {
          // 退守丹河：弃长平前哨
          state.flags.danheLine = 1
          if (alive(lianpo)) moveToward(state, lianpo, 'danhe')
          const cp = state.cities.changping
          if (cp) { cp.garrison = Math.max(3000, Math.round(cp.garrison * 0.45)); cp.grain = Math.max(4, cp.grain - 20) }
          line(state, 'court', '丹河', '弃长平前哨，收兵退守丹河谷。防线短而险要失，先机让与秦军。', 'mid', 1, true)
        }
        break
      case 'd3':
        if (optionId === 'opt1') {
          // 史实：换赵括为将，并军出击
          state.flags.zhaokuo = 1
          if (alive(main)) {
            if (alive(lianpo)) {
              main.troops += lianpo.troops
              lianpo.removed = true
              lianpo.troops = 0
            }
            main.pos = { kind: 'city', city: 'changping' }
            main.order = { task: 'march', target: 'danhe', sinceTick: state.tick, arrived: false, waitTicks: 0 }
            main.route = []
            main.morale = clamp(main.morale + 2, 5, 100)
          }
          state.vars.courtPressure = 2
          line(state, 'court', '邯郸', '赵括代廉颇为将，悉更约束，并前军于主力，渡丹水而进。秦军闻之，密以白起为上将军。', 'high', 0, true)
        } else if (optionId === 'opt2') {
          // 坚持持重
          state.flags.lianpoStays = 1
          if (alive(lianpo)) { holdAt(state, lianpo); lianpo.morale = clamp(lianpo.morale + 3, 5, 100) }
          if (alive(main)) { holdAt(state, main); main.morale = clamp(main.morale + 2, 5, 100) }
          state.vars.courtPressure = 3
          state.vars.holdScore = (state.vars.holdScore ?? 0) + 5
          line(state, 'court', '长平', '军前抗命：仍以廉颇持重之策，坚壁不出。使者去，赵廷之议未息。', 'high', 0, true)
        } else {
          // 增兵固守
          state.flags.reinforce = 1
          const hd = state.cities.handan
          if (hd) hd.garrison = Math.max(2000, hd.garrison - 20000)
          if (alive(main)) {
            main.troops += 20000
            main.order = { task: 'march', target: 'changping', sinceTick: state.tick, arrived: false, waitTicks: 0 }
            main.route = []
          }
          state.vars.holdScore = (state.vars.holdScore ?? 0) + 3
          state.vars.courtPressure = (state.vars.courtPressure ?? 0) + 3
          line(state, 'court', '邯郸', '自邯郸再发一军，增戍长平—丹河；然粮道愈长，转输愈难。', 'mid', 0, true)
        }
        break
      case 'd4':
        if (optionId === 'opt1') {
          // 史实：全军追击，入其彀中
          state.flags.chase = 1
          if (alive(main)) {
            moveToward(state, main, 'guanglang')
            main.morale = clamp(main.morale + 5, 5, 100)
          } else if (alive(lianpo)) {
            moveToward(state, lianpo, 'guanglang')
          }
          const w = army(state, 'qin-wanghe')
          if (alive(w)) moveToward(state, w, 'gaodu')
          const qm = army(state, 'qin-main')
          if (alive(qm)) moveToward(state, qm, 'gaodu')
          const qb = army(state, 'qin-qibing')
          if (alive(qb)) { moveToward(state, qb, 'duanshi'); qb.stealth = 0.35 }
          line(state, 'border', '光狼城', '秦军佯败而退，弃垒数处。赵军悉众逐之，旌旗相属数十里。', 'high', 0, true)
          report(state, 'scout', '野王', 'politics.feint', { place: '光狼城' }, false, 1)
        } else if (optionId === 'opt2') {
          // 先遣斥候：识破佯败
          state.flags.scoutAmbush = 1
          state.tokens = clamp(state.tokens + 1, 0, 3)
          const qb = army(state, 'qin-qibing')
          if (alive(qb)) qb.stealth = 0.2
          if (alive(main)) holdAt(state, main)
          if (alive(lianpo)) holdAt(state, lianpo)
          state.vars.courtPressure = (state.vars.courtPressure ?? 0) + 2
          line(state, 'scout', '长平', '遣斥候四出，探得秦军本营已东移，其退非真败。军前按兵三日，窥明敌情。', 'high', 0, true)
        } else {
          // 按兵不动
          state.flags.holdStill = 1
          if (alive(main)) holdAt(state, main)
          if (alive(lianpo)) holdAt(state, lianpo)
          state.vars.holdScore = (state.vars.holdScore ?? 0) + 4
          state.vars.courtPressure = (state.vars.courtPressure ?? 0) + 6
          line(state, 'court', '长平', '不逐其退，还守壁垒。秦军求战不得，赵廷之使又至。', 'mid', 1, true)
        }
        break
      case 'd5':
        if (optionId === 'opt1') {
          // 史实：分兵护粮道，奇兵仍断之
          state.flags.splitGrain = 1
          state.vars.grainCutDay = state.tick + 4
          if (alive(grain)) { holdAt(state, grain); grain.morale = clamp(grain.morale + 4, 5, 100) }
          if (alive(main)) main.foodDays = clamp(main.foodDays - 2, 0, 24)
          line(state, 'court', '端氏道', '分遣粮队与护军守端氏、武安之冲；秦奇兵行踪不明。', 'high', 0, true)
        } else if (optionId === 'opt2') {
          // 集中兵力求战
          state.flags.allIn = 1
          state.vars.grainCutDay = state.tick + 3
          if (alive(main)) {
            main.morale = clamp(main.morale + 4, 5, 100)
            moveToward(state, main, 'guanglang')
          }
          if (alive(grain)) grain.morale = clamp(grain.morale - 6, 5, 100)
          line(state, 'court', '长平', '不护粮道，并力与秦军决战。后路之险，付之不问。', 'mid', 1, true)
        } else {
          // 遣使向齐楚求援
          state.flags.reliefAsked = 1
          state.vars.reliefEta = 18 + (state.seed % 5)
          if (alive(bianqi)) { holdAt(state, bianqi); bianqi.morale = clamp(bianqi.morale + 3, 5, 100) }
          state.vars.courtPressure = clamp((state.vars.courtPressure ?? 0) - 3, 0, 100)
          line(state, 'envoy', '邯郸', '遣使入齐、楚，以粮道之危告诸侯，请其出兵。使者东去，援军未可知。', 'high', 0, true)
        }
        break
      case 'd6':
        if (optionId === 'opt1') {
          // 史实：四队突围，不成
          state.flags.breakout4 = 1
          if (alive(main)) {
            damageArmy(main, 0.16, state)
            main.morale = clamp(main.morale - 12, 5, 100)
            main.foodDays = clamp(main.foodDays - 3, 0, 24)
          }
          for (const id of ['danhe', 'guanglang', 'duanshi']) {
            const c = state.cities[id]
            if (c) {
              c.owner = 'qin'
              c.garrison = Math.max(600, Math.round(c.garrison * 0.4))
            }
          }
          state.vars.encircled = 1
          report(state, 'border', '长平', 'politics.ring', { place: '长平' }, true, 0)
          line(state, 'border', '长平', '赵军四队并出，各向一面冲之。秦军壁垒重叠，士卒不得出，折损而还。', 'high', 1, true)
        } else if (optionId === 'opt2') {
          // 固守待援
          state.flags.holdWait = 1
          if (alive(main)) {
            main.morale = clamp(main.morale - 4, 5, 100)
            main.foodDays = clamp(main.foodDays - 3, 0, 24)
            damageArmy(main, 0.03, state)
          }
          state.vars.holdScore = (state.vars.holdScore ?? 0) + 3
          if (state.flags.reliefAsked === 1) state.vars.reliefEta = Math.min(state.vars.reliefEta ?? 20, 8)
          line(state, 'court', '长平', '敛兵自守，闭壁不出。诸将分壁拒守，日望东道之援。', 'high', 0, true)
        } else {
          // 举军就降
          state.flags.surrender = 1
          state.vars.surrenderTick = state.tick
          if (alive(main)) {
            main.morale = clamp(main.morale - 30, 5, 100)
            main.foodDays = 0
          }
          report(state, 'deserter', '长平', 'changping.surrender', {}, true, 0)
        }
        break
      case 'd7':
        if (optionId === 'opt1') {
          // 史实：罢战就降
          state.flags.surrender = 1
          state.vars.surrenderTick = state.tick
          if (alive(main)) {
            damageArmy(main, 0.08, state)
            main.morale = clamp(main.morale - 25, 5, 100)
          }
          report(state, 'deserter', '长平', 'changping.surrender', {}, true, 0)
        } else if (optionId === 'opt2') {
          // 死战到底
          state.flags.deathStand = 1
          if (alive(main)) {
            main.morale = clamp(main.morale + 8, 5, 100)
            main.foodDays = 0
            damageArmy(main, 0.12, state)
          }
          line(state, 'court', '长平', '不降不遁，尽锐冲秦军本营。士卒饥疲，然无一人言退者。', 'high', 1, true)
        } else {
          // 分兵夜遁
          state.flags.nightEscape = 1
          if (alive(main)) {
            damageArmy(main, (state.vars.encircled ?? 0) === 1 ? 0.3 : 0.22, state)
            main.morale = clamp(main.morale - 3, 5, 100)
            moveToward(state, main, 'jinyang')
          }
          report(state, 'deserter', '长平', 'changping.nightescape', {}, true, 0)
        }
        break
      case 'd8':
        if (optionId === 'opt1') {
          // 收容残部
          state.flags.rally = 1
          if (alive(main)) {
            main.troops = Math.min(main.initialTroops, main.troops + 4000)
            main.morale = clamp(main.morale + 3, 5, 100)
            moveToward(state, main, 'changping')
          }
          report(state, 'court', '长平', 'changping.rally', {}, false, 0)
        } else if (optionId === 'opt2') {
          // 退保晋阳
          state.flags.retreatJinyang = 1
          if (alive(main)) { moveToward(state, main, 'jinyang'); main.morale = clamp(main.morale - 2, 5, 100) }
          if (alive(bianqi)) holdAt(state, bianqi)
          const jy = state.cities.jinyang
          if (jy) jy.garrison = jy.garrison + 5000
          line(state, 'court', '晋阳', '弃上党，退保晋阳、离石一线。存军而失地，赵廷之议未已。', 'mid', 1, true)
        } else {
          // 遣使议和
          state.flags.peace = 1
          const qm = army(state, 'qin-main')
          if (alive(qm)) qm.morale = clamp(qm.morale - 3, 5, 100)
          state.vars.courtPressure = clamp((state.vars.courtPressure ?? 0) - 5, 0, 100)
          if (alive(main)) holdAt(state, main)
          line(state, 'envoy', '邯郸', '遣使入秦议和，欲以地换兵。秦人受其使而不许其请。', 'mid', 0, true)
        }
        break
      default:
        break
    }
  },

  aiTick(state, campaign, narrative): void {
    void campaign
    void narrative
    const t = state.tick
    // 秦军的日程：前军先出，后队继之，本营最后东来。目标地若有赵军则不入，
    // 免得变成旷野混战（秦军只按自己的节奏收口，收口由 grainLine / encircled 表现）。
    const push = (tag: string, id: string, target: string): void => {
      if (state.flags['mv:' + tag] === 1) return
      if (zhaoAt(state, target)) return
      const a = army(state, id)
      if (!alive(a)) { state.flags['mv:' + tag] = 1; return }
      state.flags['mv:' + tag] = 1
      moveToward(state, a, target)
    }
    if (t >= 5) push('w1', 'qin-wanghe', 'gaodu')
    if (t >= 8) push('y1', 'qin-yewang', 'gaodu')
    if (t >= 14) push('m1', 'qin-main', 'yewang')
    if (t >= 18) push('m2', 'qin-main', 'gaodu')
    if (t >= 12) push('r1', 'qin-qi', 'anyi')
    // 奇兵走端氏道：只此一部可以进赵境，它不进壁垒，只断粮道
    if (state.flags.chase === 1 || state.flags.allIn === 1) {
      if (t >= 19) push('q1', 'qin-qibing', 'duanshi')
    }
    if (state.flags.splitGrain === 1 && t >= 20) push('q2', 'qin-qibing', 'duanshi')
    if (state.flags.allIn === 1 && t >= 21) push('q3', 'qin-qibing', 'wuan')
    if (state.flags.reliefArrived === 1) {
      push('h1', 'qin-hedong', 'xingyang')
      push('h2', 'qin-yewang', 'xingyang')
    }
    // 秦骑巡弋：不打仗，只把「敌骑出现在侧后」这件事报出来
    if (t === 13 || t === 26) {
      const q = army(state, 'qin-qi')
      if (alive(q)) report(state, 'scout', '太行陉', 'intel.sighting', { place: '太行陉', band: '不满一万' }, false, 0)
    }
  },

  onTick(state, campaign, narrative): void {
    void campaign
    void narrative
    courtTick(state)
    grainTick(state)
    encircleTick(state)
    holdTick(state)
    qinTick(state)
    scriptTick(state, campaign)
    // 军情急至：先报一句「请即决断」，免得玩家在结算界面才发现要决策
    if (!state.over && !state.pendingNode) {
      const node = nextNode(state)
      if (node) {
        const title = campaign.decisions.find(d => d.id === node)?.title ?? ''
        report(state, 'note', '军前', 'node.open', { title }, true, 0)
      }
    }
  },

  checkEnd(state, campaign): void {
    void campaign
    if (state.over) return
    const main = army(state, 'zhao-main')
    const lianpo = army(state, 'zhao-lianpo')
    const mainAlive = alive(main)
    let field = 0
    for (const id of ZHAO_FIELD) {
      const a = army(state, id)
      if (alive(a)) field += a.troops
    }
    // 史实主线：粮尽解甲，部众离散，不复成军
    if (state.flags.surrender === 1 && (state.flags.evEnd === 1 || state.tick >= pacedDay(state, campaign, 46))) { end(state, 'annihilated'); return }
    if (!mainAlive && !alive(lianpo) && state.tick >= 20) { end(state, 'annihilated'); return }
    // 改写成功线：关东诸侯之援至，秦军分兵东顾
    if (mainAlive && state.flags.reliefArrived === 1 && state.tick >= pacedDay(state, campaign, 46)) { end(state, 'relief'); return }
    // 突围保全：弃上党而全军东归
    if (mainAlive && state.tick >= pacedDay(state, campaign, 48)
      && (state.flags.nightEscape === 1 || state.flags.retreatJinyang === 1)
      && main.troops >= main.initialTroops * 0.3
      && (state.vars.encircled ?? 0) !== 1) { end(state, 'breakout'); return }
    // 守到秦军粮尽：壁垒未失、主力未困，秦军转输先枯
    if (mainAlive && state.tick >= pacedDay(state, campaign, 50)
      && state.flags.qinStarved === 1
      && (state.vars.encircled ?? 0) !== 1
      && state.cities.changping?.owner === 'zhao'
      && main.foodDays > 0) { end(state, 'hold'); return }
    if (field < 120000 && state.tick >= 30) { end(state, 'rout'); return }
    // 合围断粮、野战折损过重而仍未解甲：部众先溃
    if (mainAlive && state.flags.surrender !== 1 && state.tick >= pacedDay(state, campaign, 52)
      && (state.vars.encircled ?? 0) === 1 && main.troops < main.initialTroops * 0.65) { end(state, 'rout'); return }
    if (state.tick >= pacedDay(state, campaign, HARD_LIMIT)) end(state, mainAlive ? 'stalemate' : 'annihilated')
  },

  score(state, campaign): OpsScore {
    const initialOf = (id: string): number => campaign.armies.find(a => a.id === id)?.troops ?? 0
    const lostOf = (id: string): number => {
      const a = state.armies[id]
      return a ? Math.max(0, initialOf(id) - a.troops) : initialOf(id)
    }
    const qinLost = ['qin-main', 'qin-wanghe', 'qin-yewang', 'qin-hedong', 'qin-qibing']
      .reduce((s, id) => s + lostOf(id), 0)
    const zhaoTotal = ZHAO_FIELD.reduce((s, id) => {
      const a = state.armies[id]
      return s + (alive(a) ? a.troops : 0)
    }, 0)
    const saved = clamp(zhaoTotal / ZHAO_INITIAL, 0, 1)
    const held = state.vars.heldDays ?? 0
    const cp = state.cities.changping
    // 全军覆没的结局里，延长围困只是多受几天苦，不应靠难度给的额外天数把失败刷成更高分。
    // 失败线的「守住长平」封顶到 12 分：与具体多撑了几日无关，史实档与地狱档的分项口径一致。
    const rawObjective = Math.round(clamp((held / 60) * 30 + (cp && cp.owner === 'zhao' ? 3 : 0), 0, 30))
    const objective = state.endingId === 'annihilated' ? Math.min(rawObjective, 12) : rawObjective
    const enemy = Math.round(clamp(qinLost / 150000, 0, 1) * 20)
    const savedPart = Math.round(saved * 20)
    const zhaoCities = Object.values(state.cities).filter(c => c.owner === 'zhao').length
    const cityPart = Math.round(clamp(zhaoCities / 10, 0, 1) * 10)
    const grainPart = Math.round(clamp((state.vars.grainOkDays ?? 0) / Math.max(1, state.tick), 0, 1) * 10)
    const tempo: Record<string, number> = { relief: 10, hold: 10, breakout: 9, rout: 4, stalemate: 5, annihilated: 1 }
    const endingId = state.endingId ?? 'stalemate'
    const tempoPart = tempo[endingId] ?? 5
    const parts: ScorePart[] = [
      {
        key: 'objective', label: '守住长平', value: objective, max: 30,
        note: cp && cp.owner === 'zhao' ? '长平在我，已守 ' + held + ' 日' : '长平已失，守 ' + held + ' 日',
      },
      { key: 'enemy', label: '秦军折损', value: enemy, max: 20, note: '约 ' + Math.round(qinLost / 10000) + ' 万' },
      { key: 'saved', label: '主力保存', value: savedPart, max: 20, note: '保存约 ' + Math.round(saved * 100) + '%' },
      { key: 'cities', label: '城邑控制', value: cityPart, max: 10, note: '赵有 ' + zhaoCities + ' 城' },
      { key: 'grain', label: '粮道', value: grainPart, max: 10, note: (state.vars.grainLine ?? 1) === 1 ? '粮道通' : '粮道已断' },
      { key: 'tempo', label: '战役节奏', value: tempoPart, max: 10, note: '历 ' + state.tick + ' 日' },
    ]
    const raw = parts.reduce((s, p) => s + Math.min(p.value, p.max), 0)
    const factor = campaign.difficulty[state.difficulty]?.scoreFactor ?? 1
    const total = Math.min(100, Math.round(raw * factor))
    const grade: OpsScore['grade'] = gradeOf(total)
    const endings: Record<string, { title: string; text: string }> = {
      annihilated: { title: '长平之败', text: '粮尽援绝，赵军解甲，部众离散，不复成军。赵之壮丁殆尽，邯郸震动。' },
      breakout: { title: '突围保全', text: '弃上党而全军东归。地虽失而兵尚存，赵得以守邯郸。' },
      hold: { title: '守到秦军粮尽', text: '秦军远来，转输不继，壁垒之下粮尽而退。长平仍在赵手。' },
      relief: { title: '诸侯之援', text: '关东诸侯出兵，秦军分兵御之，长平之围遂解。赵军主力得以保全。' },
      rout: { title: '溃退', text: '壁垒既失，部众溃散。赵军退保邯郸，上党之地尽归秦。' },
      stalemate: { title: '相持', text: '两军壁垒相望，战不能决。战役在僵持中收束。' },
    }
    const ending = endingOf(endings, endingId, 'stalemate')
    return {
      grade, total, parts, endingId,
      endingTitle: ending.title, endingText: ending.text,
      deviation: deviationOf(state, endingId),
      highlights: [
        { label: '长平', value: cp && cp.owner === 'zhao' ? '在我' : '已失' },
        { label: '粮道', value: (state.vars.grainLine ?? 1) === 1 ? '通' : '断' },
        { label: '主力', value: Math.round(saved * 100) + '%' },
        { label: '历时', value: state.tick + ' 日' },
      ],
      lines: dedupe(state.log).slice(-10),
    }
  },

  powerMod(state, campaign, armyId, side): number {
    void campaign
    const a = state.armies[armyId]
    if (!a || a.removed) return 1
    const cityId = a.pos.kind === 'city' ? a.pos.city : null
    if (!cityId) return 1
    const wall = cityId === 'changping' || cityId === 'danhe'
    if (!wall) return 1
    if (a.faction === 'zhao' && side === 'defender') {
      // 壁垒与守备经验：持重日久的赵军凭壁而守
      return 1.1 + clamp((state.vars.holdScore ?? 0) / 220, 0, 0.18)
    }
    if (a.faction === 'qin' && side === 'attacker') return 0.95
    return 1
  },

  hud(state, campaign): { pressureText: string; objectiveText: string; stageText: string } {
    void campaign
    const pressure = Math.round(state.vars.courtPressure ?? 0)
    const cp = state.cities.changping
    const grain = (state.vars.grainLine ?? 1) === 1 ? '粮道通' : '粮道断'
    return {
      pressureText: '庙堂催战 ' + pressure,
      objectiveText: cp && cp.owner === 'zhao' ? '长平在我' : '长平已失',
      stageText: state.tick < 12 ? '入上党' : state.tick < 25 ? '丹河对峙' : state.tick < 40 ? '断粮与合围' : '善后',
    }
  },
}

function deviationOf(state: OpsState, endingId: string): string {
  if (endingId === 'annihilated') return '与史实同：粮道被断，主力解甲于长平，不复成军。'
  if (endingId === 'relief') return '与史实异：诸侯之师西出荥阳，秦军分兵御之，长平之围得解。'
  if (endingId === 'hold') return '与史实异：赵军坚壁不出，秦军转输不继，粮尽而退。'
  if (endingId === 'breakout') return '与史实异：赵军乘夜突围，弃上党而全军东归。'
  if (endingId === 'rout') return '半与史实同：主力未全解甲，然壁垒尽失，上党入秦。'
  void state
  return '两军相持至期，战不能决。'
}

export default rules
export { rules as changpingRules }
