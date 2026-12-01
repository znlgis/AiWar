import { describe, expect, it } from 'vitest'
import {
  advanceOpsDay, canIssueOpsOrder, createOpsState, issueOpsOrder, makeRng, resolveOpsNode,
  shortestRoute, timeoutOpsNode, clamp,
} from '../src/index.js'
import type { OpsCampaign, OpsNarrative, OpsRules, OpsState } from '../src/index.js'

// 内核只剩 ops 一条路径，测试的职责也随之收窄：
// 这里只钉「主循环不变量」与「纯函数口径」，战役平衡交给 packages/content 的回归。

const opsCampaign: OpsCampaign = {
  meta: {
    id: 'ops-test', title: 'T', subtitle: '', era: '', premise: '', dateLabel: '', startLabel: '',
    playerRole: '', background: '', objective: '', infoTip: '', dossier: [], disclaimer: '',
  },
  playerFaction: 'red',
  enemyFactions: ['blue'],
  factions: { red: { name: '红军', color: '#a00', short: '红' }, blue: { name: '蓝军', color: '#00a', short: '蓝' } },
  mapWidth: 100,
  mapHeight: 100,
  cities: [
    { id: 'a', name: 'A', x: 0, y: 0, owner: 'red', kind: 'city', garrison: 1000, wall: 1, grain: 50 },
    { id: 'b', name: 'B', x: 50, y: 0, owner: 'red', kind: 'city', garrison: 1000, wall: 1, grain: 50 },
    { id: 'far', name: 'FAR', x: 99, y: 0, owner: 'red', kind: 'city', garrison: 1000, wall: 1, grain: 50 },
  ],
  roads: [
    { id: 'a-b', from: 'a', to: 'b', days: 4, kind: 'road' },
    { id: 'b-far', from: 'b', to: 'far', days: 4, kind: 'road' },
  ],
  armies: [{ id: 'red-1', name: '红一', faction: 'red', commander: 'X', troops: 10000, type: 'infantry', morale: 80, fatigue: 0, training: 1, foodDays: 30, city: 'a' }],
  decisions: [{ id: 'n1', title: '军议', prompt: '打不打？', options: [{ id: 'opt1', label: '进攻', desc: '' }, { id: 'opt2', label: '固守', desc: '' }], defaultOption: 'opt1' }],
  difficulty: {
    hist: { id: 'hist', name: '史实', label: '', intelDelay: 1, strengthError: 0.2, falseReportPerTenDays: 0, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.1, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.8 },
    normal: { id: 'normal', name: '普通', label: '', intelDelay: 2, strengthError: 0.3, falseReportPerTenDays: 0.5, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.2, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.6 },
    hard: { id: 'hard', name: '困难', label: '', intelDelay: 3, strengthError: 0.5, falseReportPerTenDays: 1, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.3, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.4 },
    hell: { id: 'hell', name: '地狱', label: '', intelDelay: 4, strengthError: 0.6, falseReportPerTenDays: 2, scoutEfficiency: 1, enemyIntelQuality: 1, feintBreakChance: 0.5, decisionSeconds: 60, supplyFactor: 1, scoreFactor: 1, defaultQuality: 0.2 },
  },
  balance: { battleIntensity: 0.1, ambushMultiplier: 2, routTroopRatio: 0.5, routMorale: 25, supplyFactor: 1, maxFoodDays: 40, resupplyDays: 3, siegeGarrisonLoss: 0.01, siegeGrainLoss: 1, desertionPerDay: 0.01 },
  weather: [{ id: 'clear', label: '晴' }],
  rulesId: 'ops-test',
}

// 规则桩：Score 与 OpsScore 合并后，这里不再需要 as unknown as 强转，
// 少写的可选字段（highlights/lines）由类型自己承认。
const opsRules: OpsRules = {
  id: 'ops-test',
  opening: () => {},
  triggerNode: () => null,
  applyDecision: () => {},
  aiTick: () => {},
  checkEnd: () => {},
  score: () => ({ grade: 'B', total: 50, parts: [], endingId: 'x', endingTitle: '', endingText: '', deviation: '' }),
}

const narrator: OpsNarrative = { line: () => '' }

function freshState(seed = 1): OpsState {
  return createOpsState(opsCampaign, 'normal', seed)
}

describe('内核纯函数', () => {
  it('确定性随机按 domain 与 salt 分叉，同参同值', () => {
    const a = makeRng(42, 1)
    const b = makeRng(42, 1)
    const c = makeRng(42, 2)
    expect(a('combat')).toBe(b('combat'))
    expect(a('combat')).not.toBe(c('combat'))
    expect(a('combat', 1)).not.toBe(a('combat', 2))
  })

  it('clamp 夹在区间内', () => {
    expect(clamp(-1, 0, 3)).toBe(0)
    expect(clamp(9, 0, 3)).toBe(3)
    expect(clamp(2, 0, 3)).toBe(2)
  })

  it('最短路按路程天数选路，不按跳数', () => {
    // a→c 直连 9 日，绕 b 只要 2+3=5 日：按天数走才不会被直连骗过去
    const roads = [
      { id: 'a-c', from: 'a', to: 'c', days: 9, kind: 'road' as const },
      { id: 'a-b', from: 'a', to: 'b', days: 2, kind: 'road' as const },
      { id: 'b-c', from: 'b', to: 'c', days: 3, kind: 'road' as const },
    ]
    expect(shortestRoute(roads, 'a', 'c')).toEqual(['b', 'c'])
    expect(shortestRoute(roads, 'a', 'z')).toEqual([])
  })
})

describe('ops 主循环不变量', () => {
  it('每支部队一天只推进一次（aiTick 前后的两次 moveArmies 不能叠加）', () => {
    // 回归：advanceOpsDay 在 aiTick 前后各调一次 moveArmies，若不设闸，
    // 先动过的部队当天会走两段路，实际行军速度翻倍。
    const state = freshState()
    issueOpsOrder(state, { task: 'march', armyIds: ['red-1'], target: 'far' })
    const army = state.armies['red-1']!
    // 第 1 日：命令当日生效并开始行进（a→b，4 日路程）
    advanceOpsDay(state, opsCampaign, narrator, opsRules)
    expect(army.pos.kind).toBe('road')
    const afterDay1 = army.pos.kind === 'road' ? army.pos.progress : 1
    // 当日进度必须是「一日份」（1/4），而不是两日份（1/2）
    expect(afterDay1).toBeLessThanOrEqual(0.25 + 1e-9)

    // 连续推进到跨城：4 日走完一段路，第 5 日才应抵达 b
    for (let i = 0; i < 3; i++) advanceOpsDay(state, opsCampaign, narrator, opsRules)
    expect(army.pos.kind).toBe('road')
    advanceOpsDay(state, opsCampaign, narrator, opsRules)
    expect(army.pos.kind).toBe('city')
    expect(army.pos.kind === 'city' ? army.pos.city : '').toBe('b')
  })

  it('军令消耗军令牌，驻守不消耗；令牌耗尽后只能驻守', () => {
    const state = freshState()
    expect(state.tokens).toBe(2)
    issueOpsOrder(state, { task: 'hold', armyIds: ['red-1'] })
    expect(state.tokens).toBe(2)
    issueOpsOrder(state, { task: 'march', armyIds: ['red-1'], target: 'b' })
    expect(state.tokens).toBe(1)
    issueOpsOrder(state, { task: 'march', armyIds: ['red-1'], target: 'b' })
    expect(state.tokens).toBe(0)
    expect(canIssueOpsOrder(state, { task: 'march', armyIds: ['red-1'], target: 'b' })).toBe('没有可用的军令牌')
    expect(canIssueOpsOrder(state, { task: 'hold', armyIds: ['red-1'] })).toBeNull()
  })

  it('同 seed 同操作得到同一状态（读档复算的前提）', () => {
    const run = (): string => {
      const state = freshState(7)
      issueOpsOrder(state, { task: 'march', armyIds: ['red-1'], target: 'far' })
      for (let i = 0; i < 3; i++) advanceOpsDay(state, opsCampaign, narrator, opsRules)
      return JSON.stringify(state)
    }
    expect(run()).toBe(run())
  })

  it('战役结束后不再推进', () => {
    const state = freshState()
    state.over = true
    const tick = state.tick
    const r = advanceOpsDay(state, opsCampaign, narrator, opsRules)
    expect(r.over).toBe(true)
    expect(state.tick).toBe(tick)
  })
})

describe('决策节点', () => {
  it('同一节点只结算一次，账本只记一条', () => {
    const state = freshState()
    state.pendingNode = 'n1'
    expect(resolveOpsNode(state, opsCampaign, narrator, opsRules, 'n1', 'opt2')).toBe(true)
    expect(state.pendingNode).toBeNull()
    expect(state.resolvedNodes).toEqual(['n1'])
    expect(state.choiceLog).toHaveLength(1)
    // 重复结算必须被挡掉：否则日志/账本会被同一次选择刷屏
    expect(resolveOpsNode(state, opsCampaign, narrator, opsRules, 'n1', 'opt2')).toBe(false)
    expect(state.choiceLog).toHaveLength(1)
  })

  it('逾时结算按默认方案执行，但要付一枚军令牌', () => {
    const state = freshState()
    state.pendingNode = 'n1'
    const before = state.tokens
    timeoutOpsNode(state, opsCampaign, narrator, opsRules)
    expect(state.tokens).toBe(before - 1)
    expect(state.pendingNode).toBeNull()
    expect(state.choiceLog[0]).toMatchObject({ nodeId: 'n1', optionId: 'opt1', timeout: true })
  })
})
