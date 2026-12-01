import { describe, expect, it } from 'vitest'
import { OPS_PACKS, runPack } from './helpers.js'

describe('十战全部跑得通', () => {
  it('每场战役都能在 120 日内结束，节点按序触发', () => {
    for (const pack of OPS_PACKS) {
      const { state, score, decisions } = runPack(pack, { seed: 1 })
      console.log(pack.id, '->', score.endingId, score.grade, score.total, 'tick', state.tick,
        'decisions', decisions.length, 'cas', JSON.stringify(state.casualties))
      expect(state.tick, pack.id + ' 推进太少').toBeGreaterThan(3)
      expect(decisions.length, pack.id + ' 决策节点太少').toBeGreaterThan(2)
      expect(state.over, pack.id + ' 未在 120 日内结束').toBe(true)
      // 结局 id 必须由战役规则给出，不能落到空
      expect(typeof score.endingId, pack.id + ' 缺 endingId').toBe('string')
      expect(score.endingId.length, pack.id + ' 缺 endingId').toBeGreaterThan(0)
      expect(score.total).toBeLessThanOrEqual(100)
      expect(score.grade).toMatch(/^[SABCD]$/)
    }
  })

  it('十战都在 PACKS 里，且全是 ops 引擎', () => {
    expect(OPS_PACKS.length).toBe(10)
    expect(OPS_PACKS.map(p => p.id).join(',')).toBe([
      'guiling-353bc', 'changping-260bc', 'chibi-208', 'feishui-383', 'suiyang-757',
      'ningyuan-1626', 'siduchishui-1935', 'menglianggu-1947', 'tashan-1948', 'huaihai-1948',
    ].join(','))
  })
})
