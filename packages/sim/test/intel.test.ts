import { describe, expect, it } from 'vitest'
import {
  advanceOpsDay, compactReports, createOpsState, issueOpsOrder, leadSummary, normalizeOpsTelemetry,
  visibleLeads, verifyIntelLeads, type OpsCampaign, type OpsNarrative, type OpsRules, type OpsState,
} from '../src/index.js'

const campaign: OpsCampaign = {
  meta: { id: 'intel-test', title: 'T', subtitle: '', era: '', premise: '', dateLabel: '', startLabel: '', playerRole: '', background: '', objective: '', infoTip: '', dossier: [], disclaimer: '' },
  playerFaction: 'red', enemyFactions: ['blue'], factions: { red: { name: '红军', color: '#a00', short: '红' }, blue: { name: '蓝军', color: '#00a', short: '蓝' } },
  mapWidth: 100, mapHeight: 100,
  cities: [
    { id: 'a', name: 'A城', x: 0, y: 0, owner: 'red', kind: 'city', garrison: 1100, wall: 1, grain: 50 },
    { id: 'b', name: 'B城', x: 60, y: 0, owner: 'blue', kind: 'city', garrison: 4321, wall: 1, grain: 50 },
  ],
  roads: [{ id: 'a-b', from: 'a', to: 'b', days: 2, kind: 'road' }],
  armies: [
    { id: 'red-1', name: '红一', faction: 'red', commander: '甲', troops: 12345, type: 'infantry', morale: 80, fatigue: 0, training: 1, foodDays: 30, city: 'a' },
    { id: 'blue-1', name: '蓝一', faction: 'blue', commander: '乙', troops: 65432, type: 'infantry', morale: 80, fatigue: 0, training: 1, foodDays: 30, city: 'b' },
  ],
  decisions: [],
  difficulty: {
    hist: { id: 'hist', name: '史实', label: '', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.1, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.8 },
    normal: { id: 'normal', name: '普通', label: '', intelDelay: 2, strengthError: 0.3, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.2, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.6 },
    hard: { id: 'hard', name: '困难', label: '', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.3, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.4 },
    hell: { id: 'hell', name: '地狱', label: '', intelDelay: 4, strengthError: 0.6, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.5, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.2 },
  },
  balance: { battleIntensity: 0, ambushMultiplier: 2, routTroopRatio: 0.5, routMorale: 25, supplyFactor: 1, maxFoodDays: 40, resupplyDays: 3, siegeGarrisonLoss: 0, siegeGrainLoss: 0, desertionPerDay: 0 },
  weather: [{ id: 'clear', label: '晴' }, { id: 'rain', label: '雨' }], rulesId: 'intel-test',
}
const rules: OpsRules = {
  id: 'intel-test', opening: () => {}, triggerNode: () => null, applyDecision: () => {}, aiTick: () => {}, checkEnd: () => {},
  score: () => ({ grade: 'B', total: 50, parts: [], endingId: 'x', endingTitle: '', endingText: '', deviation: '' }),
}
const narrative: OpsNarrative = { line: () => '报' }
function fresh(difficulty: OpsState['difficulty'] = 'normal', seed = 3): OpsState {
  return createOpsState(campaign, difficulty, seed)
}
function run(state: OpsState, days: number): void {
  for (let i = 0; i < days; i++) advanceOpsDay(state, campaign, narrative, rules)
}

describe('情报线索', () => {
  it('按确定性生成、送达前不可见，玩家视图不含隐藏判决', () => {
    const state = fresh()
    run(state, 25)
    expect(state.intelLeads!.length).toBeGreaterThanOrEqual(3)
    for (const l of state.intelLeads!) {
      expect(['confirmed', 'false', 'unclear']).toContain(l.verdict)
      expect(l.text).not.toMatch(/\d{4,}/)
    }
    const view = visibleLeads(state, campaign)
    expect(view.length).toBeLessThanOrEqual(state.intelLeads!.length)
    for (const l of view) {
      expect(l.arriveTick).toBeLessThanOrEqual(state.tick)
      expect(l).not.toHaveProperty('verdict')
      if (l.status === 'unverified') expect(l).not.toHaveProperty('finding')
    }
    const early = fresh()
    early.intelLeads = state.intelLeads!.map(l => ({ ...l, arriveTick: state.tick + 5, status: 'unverified', verdict: l.verdict }))
    expect(visibleLeads(early, campaign)).toEqual([])
  })

  it('玩家在指向城执行侦察才核验，回执按实情给出，确认后获得侦察加成', () => {
    const state = fresh()
    run(state, 1)
    state.tick = 10
    state.intelLeads = [
      { id: 'lead-ok', skill: 'logistics', text: '粮道或紧', city: 'a', place: 'A城', source: 'court', confidence: 'mid', issuedTick: 5, arriveTick: 6, expiresTick: 20, status: 'unverified', verdict: 'confirmed', finding: '核查属实。' },
      { id: 'lead-false', skill: 'morale', text: '军心或乱', city: 'a', place: 'A城', source: 'counsel', confidence: 'low', issuedTick: 5, arriveTick: 6, expiresTick: 20, status: 'unverified', verdict: 'false', finding: '核查不实。' },
      { id: 'lead-other', skill: 'intent', text: '敌或转进', city: 'b', place: 'B城', source: 'scout', confidence: 'low', issuedTick: 5, arriveTick: 6, expiresTick: 20, status: 'unverified', verdict: 'false', finding: '核查不实。' },
    ]
    issueOpsOrder(state, { task: 'scout', armyIds: ['red-1'], target: 'a' })
    advanceOpsDay(state, campaign, narrative, rules)
    const ok = state.intelLeads.find(l => l.id === 'lead-ok')!
    const bad = state.intelLeads.find(l => l.id === 'lead-false')!
    const other = state.intelLeads.find(l => l.id === 'lead-other')!
    expect(ok.status).toBe('confirmed')
    expect(bad.status).toBe('refuted')
    expect(other.status).toBe('unverified')
    expect(ok.verifiedTick).toBe(state.tick)
    expect(state.vars.reconBonus).toBe(1)
    const receipts = state.reports.filter(r => r.text.startsWith('核验回执：'))
    expect(receipts.map(r => r.text).join('|')).toContain('核查属实')
    expect(receipts.map(r => r.text).join('|')).toContain('核查不实')
    expect(receipts).toHaveLength(2)
    expect(state.reports.some(r => r.text.includes('军心或乱') && r.text.startsWith('核验回执'))).toBe(false)
    const after = visibleLeads(state, campaign).filter(l => l.city === 'a')
    expect(after.find(l => l.id === 'lead-ok')).toMatchObject({ status: 'confirmed', finding: '核查属实。' })
    expect(after.find(l => l.id === 'lead-ok')).not.toHaveProperty('verdict')
    const summary = leadSummary(state)
    expect(summary).toEqual({ open: 1, confirmed: 1, refuted: 1, expired: 0, inconclusive: 0 })
  })

  it('未核验线索过期；难度越高到达越慢且新线索越稀', () => {
    const totals: Record<string, { leads: number; delay: number }> = {}
    for (const d of ['hist', 'normal', 'hard', 'hell'] as const) {
      const s = fresh(d, 11)
      run(s, 32)
      const leads = s.intelLeads ?? []
      totals[d] = { leads: leads.length, delay: leads.reduce((a, l) => a + (l.arriveTick - l.issuedTick), 0) / Math.max(1, leads.length) }
      for (const l of leads) if (l.status === 'unverified') expect(s.tick).toBeLessThanOrEqual(l.expiresTick)
    }
    expect(totals.hist!.leads).toBeGreaterThanOrEqual(totals.hell!.leads)
    expect(totals.hist!.delay).toBeLessThanOrEqual(totals.hell!.delay)
    const s = fresh()
    s.intelLeads = [{ id: 'x', skill: 'weather', text: '天将雨', city: 'a', place: 'A城', source: 'merchant', confidence: 'low', issuedTick: 0, arriveTick: 0, expiresTick: 1, status: 'unverified', verdict: 'confirmed' }]
    run(s, 6)
    expect(s.intelLeads.find(l => l.id === 'x')?.status).toBe('expired')
  })

  it('缺 intelLeads 的旧存档可继续推演；重复目击只在展示层折叠', () => {
    const s = fresh()
    delete s.intelLeads
    normalizeOpsTelemetry(s)
    expect(s.intelLeads).toEqual([])
    run(s, 2)
    expect(Array.isArray(s.intelLeads)).toBe(true)
    const base = { arriveTick: 1, source: 'scout', place: 'A城', text: '同一句战报' }
    const list = [
      { ...base, id: '1', tick: 1 }, { ...base, id: '2', tick: 1 }, { ...base, id: '3', tick: 3 },
      { ...base, id: '4', tick: 6, arriveTick: 7 },
    ]
    // 两日滚动窗口：1 日首次保留，同日与第 3 日的同句并入，第 7 日送达的新报保留
    expect(compactReports(list, 4).map(r => r.id)).toEqual(['1'])
    expect(compactReports(list, 6).map(r => r.id)).toEqual(['1'])
    expect(compactReports(list, 8).map(r => r.id)).toEqual(['1', '4'])
  })

  it('线索的隐藏判决与核验回执措辞一致，不出现「不实」却被判属实', () => {
    for (const d of ['hist', 'normal', 'hard', 'hell'] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const state = fresh(d, seed)
        run(state, 40)
        for (const lead of state.intelLeads ?? []) {
          expect(['confirmed', 'false']).toContain(lead.verdict)
          if (lead.verdict === 'confirmed') expect(lead.finding).toContain('属实')
          else expect(lead.finding).not.toContain('属实')
        }
      }
    }
  })

  it('过了截止日不能补领确认奖励；难以定论与自然过期是不同状态', () => {
    const state = fresh()
    state.tick = 12
    const mk = (id: string, verdict: 'confirmed' | 'unclear', expiresTick: number) => ({
      id, skill: 'morale' as const, text: '军心不稳', city: 'a', place: 'A城', source: 'counsel' as const,
      confidence: 'low' as const, issuedTick: 5, arriveTick: 6, expiresTick, status: 'unverified' as const, verdict,
      finding: verdict === 'confirmed' ? '核查属实：军心不稳。' : '核查难定：士气仍可维持。',
    })
    state.intelLeads = [mk('late', 'confirmed', 11), mk('on-time', 'confirmed', 12), mk('unclear', 'unclear', 20)]
    const done = verifyIntelLeads(state, narrative, 'a')
    expect(done.map(l => l.id)).toEqual(['on-time', 'unclear'])
    expect(state.intelLeads.find(l => l.id === 'late')?.status).toBe('expired')
    expect(state.intelLeads.find(l => l.id === 'late')?.verifiedTick).toBeUndefined()
    expect(state.intelLeads.find(l => l.id === 'on-time')).toMatchObject({ status: 'confirmed', verifiedTick: 12 })
    expect(state.intelLeads.find(l => l.id === 'unclear')).toMatchObject({ status: 'inconclusive', verifiedTick: 12 })
    expect(state.vars.reconBonus).toBe(1)
    expect(leadSummary(state)).toMatchObject({ confirmed: 1, inconclusive: 1, expired: 1 })
    expect(visibleLeads(state, campaign).find(l => l.id === 'unclear')).toMatchObject({ status: 'inconclusive', finding: '核查难定：士气仍可维持。' })
    expect(state.reports.some(r => r.text.includes('未计入研判'))).toBe(true)
  })

  it('侦察加成在次日情报判定时确实生效且只消费一次', () => {
    let boosted = 0
    let baseline = 0
    for (let seed = 1; seed <= 60; seed++) {
      const a = fresh('normal', seed)
      const b = fresh('normal', seed)
      a.vars.scouting = 1
      b.vars.scouting = 0
      advanceOpsDay(a, campaign, narrative, rules)
      advanceOpsDay(b, campaign, narrative, rules)
      const tracesA = a.traces.filter(t => t.armyId !== 'false').length
      const tracesB = b.traces.filter(t => t.armyId !== 'false').length
      if (tracesA > tracesB) boosted++
      else if (tracesA < tracesB) baseline++
      expect(a.vars.scouting).toBe(0)
    }
    expect(boosted).toBeGreaterThan(baseline)
    expect(boosted).toBeGreaterThan(5)

    // 发令侦察：日末写入加成，次日情报判定读取后再清除。
    const s = fresh()
    issueOpsOrder(s, { task: 'scout', armyIds: ['red-1'], target: 'a' })
    advanceOpsDay(s, campaign, narrative, rules)
    expect(s.vars.scouting).toBe(1)
    // 停止持续侦察后，下一日 intelTick 消费掉加成，不应永久挂着。
    s.armies['red-1']!.order = null
    advanceOpsDay(s, campaign, narrative, rules)
    expect(s.vars.scouting).toBe(0)
  })
})
