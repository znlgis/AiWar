// 情报线索：把“敌情有噪声”变成可主动核验的有限信息玩法。
// 线索的文本与可见状态不含隐藏真值；verdict/finding 只在侦察核验后才进入报告与玩家视图。
// 本模块不访问 DOM/网络，随机数按领域派生，不改既有随机调用顺序。
import type { Confidence, SourceId } from './types.js'
import type {
  IntelLead, IntelLeadView, IntelSkill, IntelVerdict, OpsArmyState, OpsCampaign, OpsNarrative, OpsState,
} from './opsTypes.js'
import { makeRng } from './rng.js'

/** 与 opsEngine.addReport 同口径的只增报告入列；避免 intel 与引擎互相导入。 */
function pushReport(state: OpsState, source: SourceId, place: string, text: string, confidence: Confidence, delay: number, important: boolean): void {
  state.reports.push({
    id: 'r' + (++state.reportSeq), tick: state.tick, arriveTick: state.tick + delay,
    source, place, confidence, text, important,
  })
}

const SKILL_SOURCE: Record<IntelSkill, SourceId> = {
  reinforce: 'border', logistics: 'court', weather: 'merchant', morale: 'counsel', intent: 'scout',
}

interface LeadDraft {
  skill: IntelSkill
  text: string
  city: string
  place: string
  source: SourceId
  confidence: Confidence
  delay: number
  verdict: IntelVerdict
  finding: string
}

const RELIABILITY = { hist: 0.88, normal: 0.74, hard: 0.6, hell: 0.48 } as const
const CADENCE = { hist: 4, normal: 5, hard: 6, hell: 7 } as const
const MAX_OPEN = 4

function dayName(state: OpsState, tick: number): string {
  return '第' + (tick + 1) + '日'
}

function placeName(campaign: OpsCampaign, id: string): string {
  return campaign.cities.find(c => c.id === id)?.name ?? id
}

function friendlyArmies(state: OpsState): OpsArmyState[] {
  return state.armyOrder.map(id => state.armies[id]).filter((a): a is OpsArmyState => !!a && !a.removed && a.faction === state.playerFaction)
}

function enemyArmies(state: OpsState, campaign: OpsCampaign): OpsArmyState[] {
  return state.armyOrder.map(id => state.armies[id]).filter((a): a is OpsArmyState => !!a && !a.removed && campaign.enemyFactions.includes(a.faction))
}

/** 线索可指向的城：优先我军城邑（可派兵核验）或最近有敌踪的已知城。 */
function candidateCities(state: OpsState, campaign: OpsCampaign): string[] {
  return campaign.cities.filter(c => state.cities[c.id] && (state.cities[c.id]!.known || state.cities[c.id]!.owner === state.playerFaction)).map(c => c.id)
}

function buildDrafts(state: OpsState, campaign: OpsCampaign): LeadDraft[] {
  const drafts: LeadDraft[] = []
  const known = candidateCities(state, campaign)
  if (known.length === 0) return drafts
  const rng = makeRng(state.seed, state.tick)
  const pick = <T>(list: T[], domain: string, salt = 0): T | undefined => list[Math.floor(rng(domain, salt) * list.length)]
  const armies = friendlyArmies(state)
  const army = pick(armies, 'lead-army', 1)
  const enemies = enemyArmies(state, campaign)
  const tpl = campaign.intelText
  const fill = (template: string | undefined, params: Record<string, string>): string | null => {
    if (!template) return null
    return template.replace(/\{(\w+)\}/g, (_m, k: string) => params[k] ?? '')
  }
  const truthy = (domain: string) => rng(domain) < RELIABILITY[state.difficulty]
  const findingOf = (isTrue: boolean, actualBad: boolean, bad: string, good: string): string =>
    (isTrue ? '核查属实：' : '核查不实：') + (actualBad ? bad : good)
  const delayOf = (domain: string) => rng(domain) < 0.5 ? 1 : 2
  const badMorale = (a: OpsArmyState) => a.morale < 46
  const trueMorale = (a: OpsArmyState) => badMorale(a)
    ? '该部军心确实不稳，宜休整或犒赏。'
    : '该部士气尚稳，只是久战思归，不可久耗。'

  // 线索的文本是一种主张，verdict 是主张是否属实，finding 是核验得到的实际状况。
  // 先由「实际是否不利」与「这条消息是否可靠」决定主张方向，再统一选择模板，
  // 避免把实际不利的措辞配上「不实」判决，或把不利传言判成属实后发放研判奖励。

  // 1. 后勤：点名一支我军的粮况，既可核查也不直接暴露未来。
  if (army) {
    const here = army.pos.kind === 'city' ? army.pos.city : army.pos.to
    const actualBad = army.foodDays < 10 || army.supply !== 'ok'
    const isTrue = truthy('lead-truth-logi')
    const claimBad = actualBad === isTrue
    const place = placeName(campaign, here)
    const custom = fill(claimBad ? tpl?.logistics.confirmed : tpl?.logistics.false, { army: army.name, place })
    drafts.push({
      skill: 'logistics',
      text: custom ?? (claimBad
        ? '转运官报：' + army.name + '随军粮秣将尽，' + place + '一线粮道或已吃紧。'
        : '地方接济报：' + army.name + '粮道尚通，近期不至断炊，唯转运脚力渐疲。'),
      city: here, place, source: SKILL_SOURCE.logistics, confidence: 'low',
      delay: delayOf('lead-delay-logi'), verdict: isTrue ? 'confirmed' : 'false',
      finding: findingOf(isTrue, actualBad, '该部粮秣确已见底，转运不继。', '该部尚有存粮，粮道尚通，唯转运脚力渐疲。'),
    })
  }

  // 2. 增援：据敌军守备或最近目击，提示某地可能增兵；不报精确人数。
  const enemySoldier = pick(enemies, 'lead-enemy', 2)
  const targetCity = enemySoldier?.pos.kind === 'city'
    ? enemySoldier.pos.city
    : (enemySoldier?.pos.kind === 'road' ? enemySoldier.pos.to : pick(known, 'lead-city', 3))
  if (targetCity) {
    const target = state.cities[targetCity]
    const actualStrong = !!target && campaign.enemyFactions.includes(target.owner) && target.garrison > 0
    const isTrue = truthy('lead-truth-reinf')
    const claimBad = actualStrong === isTrue
    const place = placeName(campaign, targetCity)
    const custom = fill(claimBad ? tpl?.reinforce.confirmed : tpl?.reinforce.false, { place })
    drafts.push({
      skill: 'reinforce',
      text: custom ?? (claimBad
        ? '边地传报：' + place + '近日有敌军调动，似在增补守备，动向待核。'
        : '边地传报：' + place + '守备空疏，敌军主力似已他调，可在两日内乘虚。'),
      city: targetCity, place, source: SKILL_SOURCE.reinforce, confidence: 'mid',
      delay: delayOf('lead-delay-reinf'), verdict: isTrue ? 'confirmed' : 'false',
      finding: findingOf(isTrue, actualStrong, '该地确有敌军守备与调动迹象。', '该地守备确实薄弱，未见成建制敌军。'),
    })
  }

  // 3. 天气：核对当前实际天气，不把「晴日」的传言在核验后仍记作属实。
  if (known.length > 0) {
    const city = pick(known, 'lead-city', 4)!
    const actualBad = state.weather !== 'clear'
    const isTrue = truthy('lead-truth-weather')
    const claimBad = actualBad === isTrue
    const place = placeName(campaign, city)
    const custom = fill(claimBad ? tpl?.weather.confirmed : tpl?.weather.false, { place })
    drafts.push({
      skill: 'weather',
      text: custom ?? (claimBad
        ? '行商言：' + place + '一带气压有变，道路或受天气所阻，宜早定行期。'
        : '行商言：' + place + '一带天时清朗，至少旬日内不会变天，大军可期速进。'),
      city, place, source: SKILL_SOURCE.weather, confidence: 'low',
      delay: delayOf('lead-delay-weather'), verdict: isTrue ? 'confirmed' : 'false',
      finding: findingOf(isTrue, actualBad, '该地确有风雨，行军将受阻。', '该地天时暂稳，未见风雨阻路。'),
    })
  }

  // 4. 士气：只点名某支我军当下的定性状态，不报数值。
  if (armies.length > 0) {
    const a = pick(armies, 'lead-army', 5)!
    const here = a.pos.kind === 'city' ? a.pos.city : a.pos.to
    const actualBad = badMorale(a)
    const isTrue = truthy('lead-truth-morale')
    const claimBad = actualBad === isTrue
    const place = placeName(campaign, here)
    const custom = fill(claimBad ? tpl?.morale.confirmed : tpl?.morale.false, { army: a.name, place })
    drafts.push({
      skill: 'morale',
      text: custom ?? (claimBad
        ? '军前传言：' + a.name + '士气不振，士气有涣散之相，宜休整或犒赏。'
        : '军前传言：' + a.name + '斗志正盛，士气尚稳，只是久战思归。'),
      city: here, place, source: SKILL_SOURCE.morale, confidence: 'low',
      delay: delayOf('lead-delay-morale'), verdict: isTrue ? 'confirmed' : 'false',
    finding: (isTrue ? '核查属实：' : '核查不实：') + trueMorale(a),
    })
  }

  // 5. 敌军意图：据其是否在途/有行军命令，提出可证伪的下一步判断。
  if (enemies.length > 0 && known.length > 0) {
    const e = pick(enemies, 'lead-enemy', 6)!
    const here = e.pos.kind === 'city' ? e.pos.city : e.pos.to
    if (here) {
      const moving = e.pos.kind === 'road' || (!!e.order && e.order.task !== 'rest' && e.order.task !== 'hold')
      const isTrue = truthy('lead-truth-intent')
      const claimBad = moving === isTrue
      const place = placeName(campaign, here)
      const custom = fill(claimBad ? tpl?.intent.confirmed : tpl?.intent.false, { place })
      drafts.push({
        skill: 'intent',
        text: custom ?? (claimBad
          ? '前哨报：' + place + '方面敌军似将转进，前锋已作准备；目的地与时机尚未查明。'
          : '前哨报：' + place + '方面敌军按兵不动，短期不至移动，可放心调走守备。'),
        city: here, place, source: SKILL_SOURCE.intent, confidence: 'mid',
        delay: delayOf('lead-delay-intent'), verdict: isTrue ? 'confirmed' : 'false',
        finding: findingOf(isTrue, moving, '敌军确有转进调动迹象，动向仍需盯梢。', '敌军仍在驻守整备，短期未见移动。'),
      })
    }
  }
  return drafts
}

/** 玩家当时可见的线索：已送达且未隐藏。核验前不暴露 verdict/finding。 */
export function visibleLeads(state: OpsState, campaign: OpsCampaign): IntelLeadView[] {
  void campaign
  const leads = state.intelLeads ?? []
  return leads.filter(l => l.arriveTick <= state.tick).map((l): IntelLeadView => ({
    id: l.id, skill: l.skill, text: l.text, city: l.city, place: l.place, source: l.source,
    confidence: l.confidence, issuedTick: l.issuedTick, arriveTick: l.arriveTick, expiresTick: l.expiresTick,
    status: l.status,
    ...(l.status === 'confirmed' || l.status === 'refuted' || l.status === 'inconclusive' ? { finding: l.finding, verifiedTick: l.verifiedTick } : {}),
  }))
}

/**
 * 每日情报线索生成与过期：按难度调整间隔、送达延迟与真伪比例。
 * 只产生玩家可核验的线索，不改战果；返回新线索（无新增时为 null）。
 */
export function intelLeadTick(state: OpsState, campaign: OpsCampaign): void {
  const leads = state.intelLeads ?? (state.intelLeads = [])
  for (const l of leads) {
    if (l.status === 'unverified' && state.tick > l.expiresTick) l.status = 'expired'
  }
  const cadence = CADENCE[state.difficulty]
  if (state.tick % cadence !== 0) return
  const open = leads.filter(l => l.status === 'unverified' && l.arriveTick <= state.tick + 3).length
  if (open >= MAX_OPEN) return
  const drafts = buildDrafts(state, campaign)
  if (drafts.length === 0) return
  const rng = makeRng(state.seed, state.tick)
  const start = Math.floor(rng('lead-start') * drafts.length)
  // 先发最贴近当下战局的一条：有粮况/士气问题优先，否则轮转主题
  const idx = (start + Math.floor(state.tick / cadence)) % drafts.length
  const draft = drafts[idx]
  const lead: IntelLead = {
    id: 'lead-' + state.tick + '-' + (leads.length + 1),
    skill: draft.skill,
    text: draft.text,
    city: draft.city,
    place: draft.place,
    source: draft.source,
    confidence: draft.confidence,
    issuedTick: state.tick,
    arriveTick: state.tick + draft.delay,
    expiresTick: state.tick + draft.delay + 5 + cadence,
    status: 'unverified',
    // 真伪、措辞与核验回执在 buildDrafts 里一次定好。这里不再二次翻转
    // verdict：那会留下传闻与核验回执互相矛盾的问题，文字和判决打架。
    // 难度对误报的影响已由 RELIABILITY（史实 88% → 地狱 48%）决定。
    verdict: draft.verdict,
    finding: draft.finding,
  }
  leads.push(lead)
  // 线索以“未决传报”单独呈现，不混入已确认战报；到达时发一条轻提示
  if (draft.delay > 0) {
    pushReport(state, draft.source, draft.place, '待核传报：' + draft.text, draft.confidence, draft.delay, false)
  } else {
    pushReport(state, draft.source, draft.place, '待核传报：' + draft.text, draft.confidence, 0, false)
  }
  state.log.push(dayName(state, state.tick) + '：新增待核线索（' + draft.skill + '）')
}

/**
 * 核验某城的线索：只有玩家侦察部队在城中执行侦察任务时由 logisticsTick 调用。
 * 已过时或已核验的线索不再处理；返回新核验的线索。
 */
export function verifyIntelLeads(state: OpsState, narrative: OpsNarrative, city: string): IntelLead[] {
  const leads = state.intelLeads
  if (!leads || leads.length === 0) return []
  const verified: IntelLead[] = []
  for (const lead of leads) {
    if (lead.status !== 'unverified' || lead.arriveTick > state.tick || lead.city !== city) continue
    // expiresTick 当天仍可核验，过了这一天就先标过时；不能因为日末才扫过期而白拿奖励。
    if (state.tick > lead.expiresTick) { lead.status = 'expired'; continue }
    const ok = lead.verdict === 'confirmed'
    const falseLead = lead.verdict === 'false'
    // 核验过但无法证实/证伪，区别于「从未核验而自然过期」。
    lead.status = ok ? 'confirmed' : falseLead ? 'refuted' : 'inconclusive'
    lead.verifiedTick = state.tick
    verified.push(lead)
    if (ok) {
      state.vars.reconBonus = (state.vars.reconBonus ?? 0) + 1
      state.vars.scouting = 1
      pushReport(state, 'scout', lead.place, '核验回执：' + (lead.finding ?? '线索属实。') + ' 侦察所得已记入研判。', 'high', 0, true)
    } else if (falseLead) {
      pushReport(state, 'scout', lead.place, '核验回执：' + (lead.finding ?? '原报不实。') + ' 已记下此误，勿再据传轻进。', 'high', 0, true)
    } else {
      pushReport(state, 'scout', lead.place, '核验回执：' + (lead.finding ?? '实地难以确认。') + ' 此报存疑，未计入研判。', 'mid', 0, false)
    }
    state.log.push(dayName(state, state.tick) + '：核验' + lead.place + '线索 → ' + lead.status)
    void narrative
  }
  return verified
}

/** 玩家可见的线索统计（按状态）。 */
export function leadSummary(state: OpsState): { open: number; confirmed: number; refuted: number; expired: number; inconclusive: number } {
  const out = { open: 0, confirmed: 0, refuted: 0, expired: 0, inconclusive: 0 }
  for (const l of state.intelLeads ?? []) {
    if (l.arriveTick > state.tick) continue
    if (l.status === 'unverified') out.open++
    else out[l.status]++
  }
  return out
}

/** 在正常战报流中折叠同地点同来源的重复目击：不影响 state.reports 的审计原文。 */
export function compactReports<T extends { id: string; tick: number; arriveTick: number; source: string; place: string; text: string }>(reports: T[], tick: number): T[] {
  const visible = reports.filter(r => r.arriveTick <= tick)
  const out: T[] = []
  const last = new Map<string, T>()
  for (const r of visible) {
    const key = r.source + '|' + r.place
    const prev = last.get(key)
    if (prev && r.arriveTick - prev.arriveTick <= 2 && r.text === prev.text) continue
    out.push(r)
    last.set(key, r)
  }
  return out
}
