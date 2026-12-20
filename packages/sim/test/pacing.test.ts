import { describe, expect, it } from 'vitest'
import {
  advanceOpsDay, applyMemo, buildMemo, createOpsState, findDecisionNode, maybeQueueMemo, memoInterval,
  pacedDay, pacingOffset, resolveOpsNode, timeoutOpsNode, makeReplayCode, replayOps, serializeReplay,
  parseReplayCode, type OpsCampaign, type OpsNarrative, type OpsRules, type OpsState,
} from '../src/index.js'

const difficulty = (id: OpsState['difficulty']) => ({ id, name: id, label: '', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.1, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.8 })
const campaign: OpsCampaign = {
  meta: { id: 'pacing-test', title: '排程', subtitle: '', era: '', premise: '', dateLabel: '', startLabel: '', playerRole: '', background: '', objective: '', infoTip: '', dossier: [], disclaimer: '' },
  playerFaction: 'red', enemyFactions: ['blue'], factions: { red: { name: '红', color: '#a00', short: '红' }, blue: { name: '蓝', color: '#00a', short: '蓝' } },
  mapWidth: 100, mapHeight: 100,
  cities: [{ id: 'a', name: 'A城', x: 0, y: 0, owner: 'red', kind: 'city', garrison: 1000, wall: 1, grain: 50 }],
  roads: [],
  armies: [{ id: 'red-1', name: '红一', faction: 'red', commander: '甲', troops: 10000, type: 'infantry', morale: 80, fatigue: 10, training: 1, foodDays: 30, city: 'a' }],
  decisions: [{ id: 'd1', title: '主决断', prompt: '', options: [{ id: 'opt1', label: '是', desc: '' }, { id: 'opt2', label: '否', desc: '' }], defaultOption: 'opt1' }],
  difficulty: { hist: difficulty('hist'), normal: difficulty('normal'), hard: difficulty('hard'), hell: difficulty('hell') },
  balance: { battleIntensity: 0, ambushMultiplier: 2, routTroopRatio: 0.5, routMorale: 25, supplyFactor: 1, maxFoodDays: 40, resupplyDays: 3, siegeGarrisonLoss: 0, siegeGrainLoss: 0, desertionPerDay: 0 },
  weather: [{ id: 'clear', label: '晴' }], rulesId: 'pacing-test',
  pacing: { extraDays: { hist: 4, normal: 8, hard: 12, hell: 16 }, memoEvery: 4 },
}
const rules: OpsRules = {
  id: 'pacing-test', opening: () => {}, triggerNode: (s) => s.tick === 1 ? 'd1' : null, applyDecision: (s) => { s.vars.acted = 1 }, aiTick: () => {}, checkEnd: () => {},
  score: () => ({ grade: 'B', total: 50, parts: [], endingId: 'x', endingTitle: '', endText: '', deviation: '' } as never),
}
const narrative: OpsNarrative = { line: () => '报' }
function fresh(d: OpsState['difficulty'] = 'normal'): OpsState { return createOpsState(campaign, d, 5) }

describe('节奏与军前机宜', () => {
  it('难度延后硬阈值且单调：史实 < 普通 < 困难 < 地狱', () => {
    const values = (['hist', 'normal', 'hard', 'hell'] as const).map(d => { const s = fresh(d); return pacedDay(s, campaign, 30) - 30 })
    expect(values).toEqual([4, 8, 12, 16])
    expect(pacingOffset(campaign, 'hell')).toBeGreaterThan(pacingOffset(campaign, 'hist'))
    expect(memoInterval(campaign)).toBe(4)
    expect(pacingOffset(campaign, 'normal')).toBe(8)
  })

  it('主决断待处理时不出短议；已作过决断后按间隔弹出，动态节点可查可解', () => {
    const s = fresh()
    expect(maybeQueueMemo(s, campaign)).toBeNull()
    advanceOpsDay(s, campaign, narrative, rules)
    expect(s.pendingNode).toBe('d1')
    expect(resolveOpsNode(s, campaign, narrative, rules, 'd1', 'opt2')).toBe(true)
    for (let i = 0; i < 8; i++) advanceOpsDay(s, campaign, narrative, rules)
    expect(s.pendingNode).toMatch(/^memo-1$/)
    expect(s.memoNodes?.['memo-1']).toBeTruthy()
    expect(findDecisionNode(s, campaign, 'memo-1')?.options).toHaveLength(3)
    expect(campaign.decisions.some(d => d.id === 'memo-1')).toBe(false)
    const node = s.memoNodes!['memo-1']!
    expect(resolveOpsNode(s, campaign, narrative, rules, 'memo-1', 'opt2')).toBe(true)
    expect(s.pendingNode).toBeNull()
    expect(s.vars['memo:memo-1:opt2']).toBe(1)
    expect(s.choiceLog[s.choiceLog.length - 1]).toMatchObject({ nodeId: 'memo-1', optionId: 'opt2', title: node.title })
    expect(s.replayLog[s.replayLog.length - 1]).toEqual({ kind: 'choice', nodeId: 'memo-1', optionId: 'opt2' })
  })

  it('三类情境的选项都留下可观察后果，且应用与生成时情景绑定', () => {
    for (const mode of ['food', 'tired', 'pressured', 'calm'] as const) {
      const s = fresh()
      s.tokens = mode === 'pressured' ? 1 : 2
      if (mode === 'food') s.armies['red-1']!.foodDays = 3
      if (mode === 'tired') s.armies['red-1']!.fatigue = 70
      else s.armies['red-1']!.fatigue = 0
      const node = buildMemo(s, campaign, 1)!
      expect(s.memoModes?.[node.id]).toBe(mode)
      for (const option of node.options) {
        const copy = JSON.parse(JSON.stringify(s)) as OpsState
        expect(applyMemo(copy, campaign, node.id, option.id)).toBe(true)
        expect(JSON.stringify({ ...copy, vars: undefined, memoModes: undefined })).not.toBe(JSON.stringify({ ...s, vars: undefined, memoModes: undefined }))
      }
      // 即使资源在生成后变化，效果仍按生成时情景计算
      s.armies['red-1']!.foodDays = 30
      expect(applyMemo(s, campaign, node.id, 'opt1')).toBe(true)
      expect(s.vars['memo:' + node.id + ':opt1']).toBe(1)
    }
  })

  it('低度疲劳不会误入疲劳模式；平稳短议的侦察选择实际耗令牌并获得研判加成', () => {
    const s = fresh()
    s.tokens = 2
    s.armies['red-1']!.fatigue = 10
    const calm = buildMemo(s, campaign, 1)!
    expect(s.memoModes?.[calm.id]).toBe('calm')
    expect(calm.options[0]?.label).toContain('斥候')
    applyMemo(s, campaign, calm.id, 'opt1')
    expect(s.tokens).toBe(1)
    expect(s.vars.memoRecon).toBe(1)
    expect(s.vars.scouting).toBe(1)
    expect(s.armies['red-1']!.fatigue).toBe(10)

    // 令牌吃紧的选项与效果也必须一致：选项二是斥候，不是疲劳恢复
    const p = fresh()
    p.tokens = 1
    p.armies['red-1']!.fatigue = 10
    const pressured = buildMemo(p, campaign, 1)!
    expect(p.memoModes?.[pressured.id]).toBe('pressured')
    expect(pressured.options[1]?.label).toContain('斥候')
    applyMemo(p, campaign, pressured.id, 'opt2')
    expect(p.tokens).toBe(0)
    expect(p.vars.scouting).toBe(1)
    expect(p.armies['red-1']!.fatigue).toBe(10)
  })

  it('短议可逾时、可回放，且不进入战役静态节点表', () => {
    const s = fresh()
    advanceOpsDay(s, campaign, narrative, rules)
    resolveOpsNode(s, campaign, narrative, rules, 'd1', 'opt1')
    for (let i = 0; i < 6; i++) advanceOpsDay(s, campaign, narrative, rules)
    if (!s.pendingNode) { advanceOpsDay(s, campaign, narrative, rules) }
    expect(s.pendingNode).toMatch(/^memo-/)
    const id = s.pendingNode!
    timeoutOpsNode(s, campaign, narrative, rules)
    expect(s.resolvedNodes).toContain(id)
    expect(s.replayLog[s.replayLog.length - 1]).toEqual({ kind: 'timeout' })
    expect(s.evidenceLog[s.evidenceLog.length - 1]?.nodeTitle).toBe(s.memoNodes?.[id]?.title)
    const parsed = parseReplayCode(serializeReplay(makeReplayCode('pacing-test', s)))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const air = replayOps(campaign, narrative, rules, parsed.code.difficulty, parsed.code.seed, parsed.code.actions)
    expect(air.ok, air.error).toBe(true)
    expect(air.digest).toBe(parsed.code.digest)
    expect(air.frames[air.frames.length - 1]?.state.resolvedNodes).toEqual(s.resolvedNodes)
  })
})
