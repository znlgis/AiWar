import { describe, expect, it } from 'vitest'
import {
  advanceOpsDay, captureEvidence, createOpsState, digestOpsState, evidenceFor, makeReplayCode,
  normalizeOpsTelemetry, parseReplayCode, replayOps, resolveOpsNode, serializeReplay,
  timeoutOpsNode, type OpsCampaign, type OpsNarrative, type OpsRules, type OpsState,
} from '../src/index.js'

const campaign: OpsCampaign = {
  meta: {
    id: 'replay-test', title: 'T', subtitle: '', era: '', premise: '', dateLabel: '', startLabel: '',
    playerRole: '', background: '', objective: '', infoTip: '', dossier: [], disclaimer: '',
  },
  playerFaction: 'red', enemyFactions: ['blue'],
  factions: { red: { name: '红军', color: '#a00', short: '红' }, blue: { name: '蓝军', color: '#00a', short: '蓝' } },
  mapWidth: 100, mapHeight: 100,
  cities: [
    { id: 'a', name: 'A城', x: 0, y: 0, owner: 'red', kind: 'city', garrison: 1200, wall: 1, grain: 50 },
    { id: 'b', name: 'B城', x: 80, y: 0, owner: 'blue', kind: 'city', garrison: 9876, wall: 1, grain: 50 },
  ],
  roads: [{ id: 'a-b', from: 'a', to: 'b', days: 2, kind: 'road' }],
  armies: [
    { id: 'red-1', name: '红一', faction: 'red', commander: '甲', troops: 54321, type: 'infantry', morale: 80, fatigue: 0, training: 1, foodDays: 30, city: 'a' },
    { id: 'blue-1', name: '蓝一', faction: 'blue', commander: '乙', troops: 76543, type: 'infantry', morale: 80, fatigue: 0, training: 1, foodDays: 30, city: 'b' },
  ],
  decisions: [
    { id: 'd1', title: '军议', prompt: '进还是守？', options: [{ id: 'opt1', label: '进攻', desc: '' }, { id: 'opt2', label: '固守', desc: '' }], defaultOption: 'opt1' },
    { id: 'd2', title: '再议', prompt: '继续吗？', options: [{ id: 'opt1', label: '继续', desc: '' }, { id: 'opt2', label: '暂歇', desc: '' }], defaultOption: 'opt1' },
  ],
  difficulty: {
    hist: { id: 'hist', name: '史实', label: '', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.1, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.8 },
    normal: { id: 'normal', name: '普通', label: '', intelDelay: 2, strengthError: 0.3, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.2, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.6 },
    hard: { id: 'hard', name: '困难', label: '', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 1, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.3, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.4 },
    hell: { id: 'hell', name: '地狱', label: '', intelDelay: 4, strengthError: 0.6, falseReportPerTenDays: 2, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.5, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.2 },
  },
  balance: { battleIntensity: 0, ambushMultiplier: 2, routTroopRatio: 0.5, routMorale: 25, supplyFactor: 1, maxFoodDays: 40, resupplyDays: 3, siegeGarrisonLoss: 0, siegeGrainLoss: 0, desertionPerDay: 0 },
  weather: [{ id: 'clear', label: '晴' }], rulesId: 'replay-test',
}

const rules: OpsRules = {
  id: 'replay-test',
  opening: (state, _c, n) => {
    state.reports.push({ id: 'r-init', tick: 0, arriveTick: 0, source: 'note', place: '军前', confidence: 'high', text: '开局军报', important: false })
    state.reports.push({ id: 'r-late', tick: 0, arriveTick: 5, source: 'scout', place: 'B城', confidence: 'low', text: '迟到军报', important: false })
    void n
  },
  triggerNode: (state) => state.tick === 1 ? 'd1' : state.tick === 3 && !state.resolvedNodes.includes('d2') ? 'd2' : null,
  applyDecision: (state, _c, _n, nodeId, optionId) => {
    state.vars[nodeId + '-' + optionId] = 1
    state.log.push(nodeId + ':' + optionId)
  },
  aiTick: () => {}, checkEnd: (state) => { if (state.tick >= 5) state.over = true },
  score: (state) => ({ grade: 'B', total: state.tokens * 10, parts: [], endingId: 'done', endingTitle: '终局', endingText: '', deviation: '' }),
}
const narrative: OpsNarrative = { line: (kind, params) => kind.startsWith('decision.') ? (params.node ?? '军议') + ' — ' + (params.choice ?? '依令') : (params.city ?? params.place ?? '战报') }
const fresh = (seed = 7): OpsState => {
  const s = createOpsState(campaign, 'normal', seed)
  rules.opening(s, campaign, narrative)
  normalizeOpsTelemetry(s)
  return s
}

describe('玩家证据档案', () => {
  it('冻结定策前可见信息，不含未送达军报或精确兵力/敌方真值', () => {
    const state = fresh()
    advanceOpsDay(state, campaign, narrative, rules)
    const before = JSON.stringify(state)
    const snap = captureEvidence(state, campaign, 'd1')
    expect(JSON.stringify(state)).toBe(before)
    expect(snap.tick).toBe(2)
    expect(snap.takenTick).toBe(1)
    expect(snap.reports.map(r => r.id)).toEqual(['r-init'])
    expect(snap.armies).toHaveLength(1)
    expect(snap.armies[0]).toMatchObject({ id: 'red-1', name: '红一', commander: '甲' })
    expect(snap.armies[0]!.troops).not.toMatch(/\d/)
    const raw = JSON.stringify(snap)
    expect(raw).not.toContain('76543')
    expect(raw).not.toContain('9876')
    expect(raw).not.toContain('54321')
    expect(snap.armies.some(a => a.id === 'blue-1')).toBe(false)
    expect(Object.keys(snap).sort()).toEqual(['armies', 'cities', 'intel', 'nodeId', 'nodeTitle', 'prompt', 'reports', 'takenTick', 'tick', 'tokens', 'traces', 'version', 'weather'])
    expect(snap.intel).toEqual([])
  })

  it('选择效果生效前记录并保留逾期前的证据，费用与军令仍照常生效', () => {
    const state = fresh()
    advanceOpsDay(state, campaign, narrative, rules)
    const tokensBefore = state.tokens
    const moraleBefore = state.armies['red-1']!.morale
    timeoutOpsNode(state, campaign, narrative, rules)
    expect(state.evidenceLog).toHaveLength(1)
    expect(evidenceFor(state, 'd1')?.tokens).toBe(tokensBefore)
    expect(evidenceFor(state, 'd1')?.armies[0]?.morale).toBe('振')
    expect(state.tokens).toBe(tokensBefore - 1)
    expect(state.armies['red-1']!.morale).toBe(moraleBefore - 3)
    expect(state.choiceLog[0]?.timeout).toBe(true)
    expect(state.replayLog[state.replayLog.length - 1]).toEqual({ kind: 'timeout' })
    const choiceReports = state.reports.filter(r => r.source === 'note').map(r => r.text)
    expect(choiceReports.some(t => t.includes('军议') && t.includes('进攻'))).toBe(true)
    expect(state.reports.some(r => r.source === 'court' && r.text.includes('逾时依令而行'))).toBe(true)
  })
})

describe('离线战史回放', () => {
  function play(seed = 7, timeout = false): OpsState {
    const state = fresh(seed)
    advanceOpsDay(state, campaign, narrative, rules)
    if (timeout) timeoutOpsNode(state, campaign, narrative, rules)
    else resolveOpsNode(state, campaign, narrative, rules, 'd1', 'opt2')
    advanceOpsDay(state, campaign, narrative, rules)
    advanceOpsDay(state, campaign, narrative, rules)
    resolveOpsNode(state, campaign, narrative, rules, 'd2', 'opt1')
    advanceOpsDay(state, campaign, narrative, rules)
    advanceOpsDay(state, campaign, narrative, rules)
    return state
  }

  it('回放不触碰原局，复现每一步状态与终局摘要/分数', () => {
    for (const timeout of [false, true]) {
      const original = play(7, timeout)
      const before = JSON.stringify(original)
      const replayed = replayOps(campaign, narrative, rules, original.difficulty, original.seed, original.replayLog)
      expect(replayed.ok).toBe(true)
      expect(replayed.error).toBeUndefined()
      expect(replayed.digest).toBe(digestOpsState(original))
      expect(replayed.score).toEqual(rules.score(original, campaign))
      expect(replayed.frames).toHaveLength(original.replayLog.length + 1)
      expect(replayed.frames[0]?.tick).toBe(0)
      const finalFrame = replayed.frames[replayed.frames.length - 1]!
      expect(digestOpsState(finalFrame.state)).toBe(digestOpsState(original))
      expect(finalFrame.state.evidenceLog).toHaveLength(original.evidenceLog.length)
      expect(finalFrame.state.choiceLog).toEqual(original.choiceLog)
      expect(JSON.stringify(original)).toBe(before)
    }
  })

  it('回放码是独立 JSON，拒绝未知版本、坏动作、超长表，且摘要能识别篡改', () => {
    const original = play()
    const code = makeReplayCode('replay-test', original)
    const text = serializeReplay(code)
    const parsed = parseReplayCode(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.code.actions).toEqual(original.replayLog)
    expect(parsed.code).not.toHaveProperty('state')
    expect(parseReplayCode('')).toMatchObject({ ok: false })
    expect(parseReplayCode('{bad')).toMatchObject({ ok: false })
    expect(parseReplayCode(JSON.stringify({ ...code, kind: 'other' }))).toMatchObject({ ok: false })
    expect(parseReplayCode(JSON.stringify({ ...code, v: 99 }))).toMatchObject({ ok: false })
    expect(parseReplayCode(JSON.stringify({ ...code, actions: new Array(2001).fill({ kind: 'day' }) }))).toMatchObject({ ok: false })
    const badAction = JSON.parse(text) as Record<string, unknown>
    badAction.actions = [{ kind: 'order', task: 'march', armyIds: [123], target: 'b' }]
    expect(parseReplayCode(JSON.stringify(badAction))).toMatchObject({ ok: false })
    const altered = { ...parsed.code, actions: parsed.code.actions.map(a => a.kind === 'choice' ? { ...a, optionId: 'opt1' } : a) }
    const drift = replayOps(campaign, narrative, rules, parsed.code.difficulty, parsed.code.seed, altered.actions)
    expect(drift.digest).not.toBe(parsed.code.digest)
  })

  it('乱序或无法执行的步骤明确失败，不继续重演', () => {
    const original = play()
    const actions = original.replayLog.map((a, i) => i === 2 ? { kind: 'choice' as const, nodeId: 'd2', optionId: 'opt1' } : a)
    const bad = replayOps(campaign, narrative, rules, original.difficulty, original.seed, actions)
    expect(bad.ok).toBe(false)
    expect(bad.failedAt).toBe(2)
    expect(bad.frames).toHaveLength(3)
    expect(bad.error).toContain('不一致')
    const noNode = replayOps(campaign, narrative, rules, original.difficulty, original.seed, [{ kind: 'timeout' }])
    expect(noNode.ok).toBe(false)
  })

  it('只能结算当前挂起节点的合法选项；越权或伪造选项不改变状态', () => {
    const state = fresh()
    expect(resolveOpsNode(state, campaign, narrative, rules, 'd1', 'opt1')).toBe(false)
    advanceOpsDay(state, campaign, narrative, rules)
    const before = JSON.stringify(state)
    expect(resolveOpsNode(state, campaign, narrative, rules, 'd2', 'opt1')).toBe(false)
    expect(resolveOpsNode(state, campaign, narrative, rules, 'd1', 'not-an-option')).toBe(false)
    expect(JSON.stringify(state)).toBe(before)

    const code = makeReplayCode('replay-test', state)
    const forged = [{ kind: 'day' as const }, { kind: 'choice' as const, nodeId: 'd1', optionId: 'hax' }]
    const res = replayOps(campaign, narrative, rules, code.difficulty, code.seed, forged)
    expect(res.ok).toBe(false)
    expect(res.failedAt).toBe(1)
    expect(res.error).toContain('无法生效')
  })

  it('旧状态缺日志时兜底为空数组并可继续记录', () => {
    const state = fresh()
    delete (state as Partial<OpsState>).replayLog
    delete (state as Partial<OpsState>).evidenceLog
    expect(normalizeOpsTelemetry(state)).toBe(state)
    expect(state.replayLog).toEqual([])
    expect(state.evidenceLog).toEqual([])
    advanceOpsDay(state, campaign, narrative, rules)
    expect(state.replayLog).toEqual([{ kind: 'day' }])
    expect(state.replayIncomplete).toBe(true)
    expect(() => makeReplayCode('replay-test', state)).toThrow(/缺少完整操作记录/)
  })
})
