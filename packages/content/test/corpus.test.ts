import { describe, expect, it } from 'vitest'
import { OPS_PACKS } from './helpers.js'

/**
 * 语料接线回归：十战各用自己的语料表，引擎发出的通用 key 必须句句非空，
 * 且同一 key 在两场战役里不能抽出同一句（否则就是共用了一个池子）。
 */
const REQUIRED = [
  'battle.start', 'battle.ambush_start', 'battle.rout', 'battle.ambush_win',
  'battle.annihilated', 'battle.draw', 'siege.start', 'siege.fall',
  'supply.low', 'supply.empty', 'intel.sighting', 'politics.ring',
  'politics.feint', 'opening.situation', 'node.open', 'order.blocked',
]

describe('十战语料接线', () => {
  it('每场战役都有专属语料，且覆盖引擎发出的 16 个通用 key', () => {
    for (const pack of OPS_PACKS) {
      const missing = REQUIRED.filter(key => !pack.narrative.line(key, { place: '某地', city: '某城', army: '某军', side: '我军' }, 0))
      expect(missing, pack.id + ' 缺语料：' + missing.join(',')).toEqual([])
    }
  })

  it('同一事件在不同战役里说出不同的话', () => {
    // 同一 kind、同一 salt：如果语料池相同，抽到的句子必然相同
    const samples = OPS_PACKS.map(pack => {
      const lines: string[] = []
      for (const salt of [0, 1, 2]) lines.push(pack.narrative.line('battle.start', { place: '某地' }, salt))
      return { id: pack.id, joined: lines.join('|') }
    })
    const unique = new Set(samples.map(s => s.joined))
    console.log('battle.start 抽样：', samples.map(s => s.id + '=' + s.joined.slice(0, 24)).join(' / '))
    expect(unique.size).toBe(samples.length)
  })

  it('battle.start / battle.rout / intel.sighting 每役至少三句', () => {
    for (const pack of OPS_PACKS) {
      for (const key of ['battle.start', 'battle.rout', 'intel.sighting']) {
        const got = [0, 1, 2, 3, 4].map(salt => pack.narrative.line(key, { place: '某地', winner: '我军', loser: '敌军', band: '万人' }, salt))
        expect(new Set(got).size, pack.id + ' 的 ' + key + ' 句子太少').toBeGreaterThanOrEqual(3)
      }
    }
  })
})
