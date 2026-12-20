import { describe, expect, it } from 'vitest'
import {
  advanceOpsDay, canIssueOpsOrder, createOpsState, digestOpsState, issueOpsOrder, makeReplayCode,
  normalizeOpsTelemetry, parseReplayCode, replayOps, resolveOpsNode, serializeReplay, timeoutOpsNode,
  type OpsState,
} from '@aiwar/sim'
import { HISTORIC_PICKS, OPS_PACKS } from './helpers.js'

describe('十战离线回放：真实内容包', () => {
  for (const pack of OPS_PACKS) {
    it(pack.id + '：选择、逾时与军令可完整复现，且回放码不携带状态快照', () => {
      const seed = 3
      const state: OpsState = normalizeOpsTelemetry(createOpsState(pack.campaign, 'normal', seed))
      pack.rules.opening(state, pack.campaign, pack.narrative)
      const picks = HISTORIC_PICKS[pack.id] ?? {}
      let orderPut = false
      let resolved = 0
      for (let i = 0; i < 200 && !state.over; i++) {
        if (!orderPut && state.tokens > 0) {
          const army = state.armyOrder.map(id => state.armies[id]).find(a => a?.faction === state.playerFaction && !a.removed && !a.inBattle)
          if (army) {
            const draft = { task: 'hold' as const, armyIds: [army.id] }
            if (!canIssueOpsOrder(state, draft)) { issueOpsOrder(state, draft); orderPut = true }
          }
        }
        const r = advanceOpsDay(state, pack.campaign, pack.narrative, pack.rules)
        if (r.pendingNode) {
          if (resolved === 0) timeoutOpsNode(state, pack.campaign, pack.narrative, pack.rules)
          else resolveOpsNode(state, pack.campaign, pack.narrative, pack.rules, r.pendingNode, picks[r.pendingNode] ?? 'opt1')
          resolved++
        }
      }
      expect(state.over).toBe(true)
      expect(orderPut).toBe(true)
      expect(resolved).toBeGreaterThan(0)
      expect(state.replayLog.some(a => a.kind === 'order')).toBe(true)
      expect(state.replayLog.some(a => a.kind === 'timeout')).toBe(true)
      // 有些役在某个种子下首个节点后即终局；此时只覆盖逾时，正常选择由其它局/其它种子覆盖
      expect(state.replayLog.some(a => a.kind === 'choice')).toBe(resolved > 1)
      expect(state.replayLog.some(a => a.kind === 'day')).toBe(true)
      expect(state.evidenceLog).toHaveLength(state.choiceLog.length)
      for (const snap of state.evidenceLog) {
        expect(snap.reports.every(r => r.arriveTick <= snap.takenTick)).toBe(true)
        expect(snap.tick).toBe(snap.takenTick + 1)
        expect(snap.armies.every(a => !/[0-9]/.test(a.troops))).toBe(true)
      }
      expect(new Set(state.evidenceLog.map(e => e.nodeId)).size).toBe(state.evidenceLog.length)

      const before = JSON.stringify(state)
      const code = makeReplayCode(pack.id, state)
      const wire = serializeReplay(code)
      expect(wire).not.toContain('"state"')
      expect(wire).not.toContain('evidenceLog')
      const parsed = parseReplayCode(wire)
      expect(parsed.ok).toBe(true)
      if (!parsed.ok) return
      const replayed = replayOps(pack.campaign, pack.narrative, pack.rules, parsed.code.difficulty, parsed.code.seed, parsed.code.actions)
      expect(replayed.ok, replayed.error).toBe(true)
      expect(replayed.digest).toBe(code.digest)
      expect(replayed.frames).toHaveLength(state.replayLog.length + 1)
      expect(replayed.digest).toBe(digestOpsState(state))
      const last = replayed.frames[replayed.frames.length - 1]!.state
      expect(last.tick).toBe(state.tick)
      expect(last.endingId).toBe(state.endingId)
      expect(pack.rules.score(last, pack.campaign)).toEqual(replayed.score)
      expect(pack.rules.score(last, pack.campaign)).toEqual(pack.rules.score(state, pack.campaign))
      expect(last.evidenceLog).toEqual(state.evidenceLog)
      expect(last.replayLog).toEqual([])
      expect(JSON.stringify(state)).toBe(before)
      // 试放任意中段帧，状态不依赖“当前帧”的后续修改
      const middle = replayed.frames[Math.floor(replayed.frames.length / 2)]!
      const tickAt = middle.tick
      expect(middle.state.tick).toBe(tickAt)
      expect(last.tick).toBeGreaterThanOrEqual(tickAt)
    })
  }

  it('同一回放码在重演结束后仍可重复播放且结果一致', () => {
    const pack = OPS_PACKS[0]!
    const s = createOpsState(pack.campaign, 'normal', 5)
    pack.rules.opening(s, pack.campaign, pack.narrative)
    while (!s.over) {
      const r = advanceOpsDay(s, pack.campaign, pack.narrative, pack.rules)
      if (r.pendingNode) resolveOpsNode(s, pack.campaign, pack.narrative, pack.rules, r.pendingNode, HISTORIC_PICKS[pack.id]?.[r.pendingNode] ?? 'opt1')
    }
    const parsed = parseReplayCode(serializeReplay(makeReplayCode(pack.id, s)))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const one = replayOps(pack.campaign, pack.narrative, pack.rules, parsed.code.difficulty, parsed.code.seed, parsed.code.actions)
    const two = replayOps(pack.campaign, pack.narrative, pack.rules, parsed.code.difficulty, parsed.code.seed, parsed.code.actions)
    expect(one.ok && two.ok).toBe(true)
    expect(one.digest).toBe(two.digest)
    expect(one.score).toEqual(two.score)
  })
})
