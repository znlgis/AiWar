import { describe, expect, it } from 'vitest'
import { OPS_PACKS, runPack, HISTORIC_PICKS } from './helpers.js'

describe('战役基本盘（十战）', () => {
  for (const pack of OPS_PACKS) {
    it(pack.id + ' 同种子同决策可复现', () => {
      const a = runPack(pack, { seed: 7 })
      const b = runPack(pack, { seed: 7 })
      expect(a.state.tick).toBe(b.state.tick)
      expect(a.score.total).toBe(b.score.total)
      expect(a.state.endingId).toBe(b.state.endingId)
      expect(a.decisions).toEqual(b.decisions)
    })

    it(pack.id + ' 有战报与决策', () => {
      const { state } = runPack(pack, { seed: 11 })
      expect(state.reports.length).toBeGreaterThan(3)
      expect(state.resolvedNodes.length).toBeGreaterThan(0)
      // 史实 picks 的节点 id 必须都在这役的 decisions 里（防止改 id 漏改测试表）
      const known = new Set(pack.campaign.decisions.map(d => d.id))
      for (const id of Object.keys(HISTORIC_PICKS[pack.id] ?? {})) {
        expect(known.has(id), pack.id + ' 史实表里的节点 ' + id + ' 不在 data.ts 中').toBe(true)
      }
    })
  }
})
