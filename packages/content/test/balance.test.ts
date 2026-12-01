import { describe, it } from 'vitest'
import { OPS_PACKS, runPack, CHANGPING_ALTERNATE } from './helpers.js'

/**
 * 平衡汇总：不写断言，只把十战在四档难度 × 8 个种子下的分布打出来。
 * 真正的硬断言在 regression.test.ts（史实路线门槛 + 难度梯度 + 长平双线）。
 */
describe('balance summary（十战 × 四档 × 8 seed）', () => {
  // 十役 × 四档 × 8 种子 ≈ 320 局，单测默认 5s 不够；这里给 60s，失败也只在这个用例上
  it('summary', { timeout: 60000 }, () => {
    for (const pack of OPS_PACKS) {
      for (const diff of ['hist', 'normal', 'hard', 'hell'] as const) {
        const rows: ReturnType<typeof runPack>[] = []
        for (let seed = 1; seed <= 8; seed++) rows.push(runPack(pack, { seed, difficulty: diff }))
        const avg = (f: (r: ReturnType<typeof runPack>) => number) => (rows.reduce((s, r) => s + f(r), 0) / rows.length).toFixed(1)
        const endings = [...new Set(rows.map(r => r.score.endingId))].join(',')
        console.log(pack.id, diff, 'avg=' + avg(r => r.score.total), 'grades=' + rows.map(r => r.score.grade).join(''),
          'days=' + avg(r => r.state.tick), 'endings=' + endings)
      }
    }
    if (OPS_PACKS.some(p => p.id === 'changping-260bc')) {
      const pack = OPS_PACKS.find(p => p.id === 'changping-260bc')!
      const rows = [1, 2, 3, 4].map(seed => runPack(pack, { seed, picks: CHANGPING_ALTERNATE }))
      console.log('changping alternate grades', rows.map(r => r.score.grade).join(''), 'endings', rows.map(r => r.score.endingId).join(','))
    }
  })
})
