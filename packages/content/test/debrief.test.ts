import { describe, expect, it } from 'vitest'
import { debriefForOps, debriefToText, normalizeLedgers, verdictOf } from '@aiwar/sim'
import { OPS_PACKS, HISTORIC_PICKS, runPack } from './helpers.js'

describe('debrief：不论输赢都出得来（十战）', () => {
  for (const pack of OPS_PACKS) {
    it(pack.id + ' 胜局有战报、有分析', () => {
      const { state, score } = runPack(pack, { seed: 1 })
      const debrief = debriefForOps(state, pack.campaign, score)
      expect(debrief.verdict).toBe(verdictOf(pack.campaign.meta.id, state.endingId))
      expect(debrief.chronicle.length).toBeGreaterThan(0)
      expect(debrief.reading.length).toBe(score.parts.length)
      expect(debrief.metrics.length).toBe(7)
      expect(debrief.turningPoint.text.length).toBeGreaterThan(0)
      expect(debriefToText(debrief, { campaignTitle: pack.campaign.meta.title, grade: score.grade, total: score.total }).length).toBeGreaterThan(80)
      console.log('debrief', pack.id, 'verdict', debrief.verdict, 'ending', state.endingId,
        'chronicle', debrief.chronicle.length, 'battles', debrief.battles.length,
        'cities', debrief.cities.length, 'decisions', debrief.decisions.length)
    })

    it(pack.id + ' 劣局同样有战报，且失败时给「如果当时」', () => {
      // 「全选最后一个选项」是一种无脑反向路线，至少能覆盖失败/僵持的叙述路径
      const { state, score } = runPack(pack, { seed: 2, picks: reversePicks(pack.campaign.decisions) })
      const debrief = debriefForOps(state, pack.campaign, score)
      expect(debrief.chronicle.length).toBeGreaterThan(0)
      expect(debrief.metrics.length).toBe(7)
      if (debrief.verdict === 'lose') expect(debrief.hintIfLose.length).toBeGreaterThan(10)
      else expect(debrief.hintIfLose).toBe('')
    })

    it(pack.id + ' 弃局也出残局战报', () => {
      const { state, score } = runPack(pack, { seed: 3 })
      const debrief = debriefForOps(state, pack.campaign, score, { abandoned: true })
      expect(debrief.verdict).toBe('abandoned')
      expect(debrief.verdictLabel).toBe('弃局')
      expect(debrief.headline.startsWith('战至中途')).toBe(true)
    })
  }

  it('账本记录不改变推演结果（同 seed 同决策 → 同结局同分数）', () => {
    for (const pack of OPS_PACKS) {
      const a = runPack(pack, { seed: 7 })
      const b = runPack(pack, { seed: 7 })
      expect(a.state.tick, pack.id).toBe(b.state.tick)
      expect(a.score.total, pack.id).toBe(b.score.total)
      expect(a.state.endingId, pack.id).toBe(b.state.endingId)
    }
  })

  it('旧存档缺账本字段时补空数组，不抛错', () => {
    const ledgers = normalizeLedgers({ battleLog: undefined as never })
    expect(ledgers.battleLog).toEqual([])
    expect(ledgers.cityLog).toEqual([])
    expect(ledgers.choiceLog).toEqual([])
    expect(ledgers.orderLog).toEqual([])
  })
})

function reversePicks(decisions: { id: string; options: { id: string }[] }[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const d of decisions) out[d.id] = d.options[d.options.length - 1]?.id ?? 'opt1'
  return out
}

// 保留 HISTORIC_PICKS 引用，防止未使用告警（它也被 helpers 的默认 picks 用到）
void HISTORIC_PICKS
