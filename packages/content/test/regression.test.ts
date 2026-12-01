import { describe, expect, it } from 'vitest'
import { OPS_PACKS, CHANGPING_ALTERNATE, HISTORIC_PICKS, averageTotal, bestOfThree, runPack } from './helpers.js'

/** 各役史实路线的最低评级（长平扮赵、史实线必败，单独断言） */
const MIN_GRADE: Record<string, string> = {
  'guiling-353bc': 'A',
  'chibi-208': 'A',
  'feishui-383': 'A',
  'suiyang-757': 'B',
  'ningyuan-1626': 'A',
  'siduchishui-1935': 'A',
  'menglianggu-1947': 'A',
  'tashan-1948': 'A',
  'huaihai-1948': 'B',
}

describe('战役回归（史实路线）', () => {
  for (const pack of OPS_PACKS) {
    if (pack.id === 'changping-260bc') continue
    it(pack.id + ' 史实路线可达 ' + MIN_GRADE[pack.id] + ' 以上', () => {
      const rows = [1, 2, 3].map(seed => runPack(pack, { seed }))
      const best = bestOfThree(pack)
      console.log(pack.id, 'grades', rows.map(r => r.score.grade).join(''),
        'endings', [...new Set(rows.map(r => r.score.endingId))].join(','),
        'best', best.score.endingId, best.score.grade, best.score.total)
      const order = 'SABCD'
      if (order.indexOf(best.score.grade) > order.indexOf(MIN_GRADE[pack.id]!)) {
        throw new Error(pack.id + ' 史实路线未达到 ' + MIN_GRADE[pack.id] + '（最好 ' + best.score.grade + '/' + best.score.total + '）')
      }
    })
  }

  it('长平：史实路线全军覆没，持重改写线可达 B 以上', () => {
    const pack = OPS_PACKS.find(p => p.id === 'changping-260bc')!
    const historic = [1, 2, 3].map(seed => runPack(pack, { seed }))
    console.log('changping historic', historic.map(r => r.score.endingId + '/' + r.score.grade).join(','))
    for (const row of historic) {
      expect(row.score.endingId, '长平史实线应落到 annihilated').toBe('annihilated')
    }
    const alt = [1, 2, 3].map(seed => runPack(pack, { seed, picks: CHANGPING_ALTERNATE }))
    const order = 'SABCD'
    const bestAlt = alt.reduce((a, b) => (order.indexOf(a.score.grade) <= order.indexOf(b.score.grade) ? a : b))
    console.log('changping alternate', alt.map(r => r.score.endingId + '/' + r.score.grade + '/' + r.score.total).join(','))
    expect(order.indexOf(bestAlt.score.grade), '长平持重改写线应达 B 以上').toBeLessThanOrEqual(order.indexOf('B'))
    expect(['hold', 'breakout', 'relief']).toContain(bestAlt.score.endingId)
  })

  it('难度梯度单调（史实 ≥ 地狱 − 3）', () => {
    for (const pack of OPS_PACKS) {
      const hist = averageTotal(pack, 'hist')
      const hell = averageTotal(pack, 'hell')
      console.log('difficulty', pack.id, 'hist', Math.round(hist), 'hell', Math.round(hell), 'gap', Math.round(hist - hell))
      // 分数对难度只做软约束：难度主要影响行为（胜率/兵力时长），允许 ±3 分噪声
      if (hist < hell - 3) throw new Error(pack.id + ' 难度倒挂：史实 ' + Math.round(hist) + ' 明显低于地狱 ' + Math.round(hell))
    }
  })

  it('史实 picks 表与每役决策节点一一对应', () => {
    for (const pack of OPS_PACKS) {
      const known = new Set(pack.campaign.decisions.map(d => d.id))
      for (const id of Object.keys(HISTORIC_PICKS[pack.id] ?? {})) expect(known.has(id)).toBe(true)
    }
  })
})
