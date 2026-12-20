import { describe, expect, it } from 'vitest'
import { createOpsState, resolveOpsNode } from '@aiwar/sim'
import { OPS_PACKS } from './helpers.js'

/** 决策后必须留下可观测后果：旗标、变量、城邑、部队或军令任一变化即可 */
function fingerprint(state: ReturnType<typeof createOpsState>): string {
  const armies = Object.values(state.armies).map(a =>
    [a.id, Math.round(a.troops), Math.round(a.morale), Math.round(a.fatigue), Math.round(a.foodDays),
      a.order ? a.order.task + '@' + (a.order.target ?? '') : '-'].join(':')).join('|')
  return JSON.stringify({
    flags: state.flags, vars: state.vars,
    cities: Object.values(state.cities).map(c => [c.id, c.owner, Math.round(c.garrison), Math.round(c.grain)]),
    armies,
  })
}

describe('每个决策选项都必须有可观测后果（十战）', () => {
  for (const pack of OPS_PACKS) {
    it(pack.id + ' 没有空选项', () => {
      const empty: string[] = []
      for (const node of pack.campaign.decisions) {
        for (const option of node.options) {
          // 每个选项用一份独立的新局面，避免前序效果污染判定
          const fresh = createOpsState(pack.campaign, 'normal', 1)
          fresh.pendingNode = node.id
          const before = fingerprint(fresh)
          resolveOpsNode(fresh, pack.campaign, pack.narrative, pack.rules, node.id, option.id)
          const after = fingerprint(fresh)
          if (before === after) empty.push(node.id + '/' + option.id + ' ' + option.label)
        }
      }
      if (empty.length > 0) console.log(pack.id, '空选项:', empty.join(' ; '))
      expect(empty, pack.id + ' 存在空选项（选了等于没选）：\n' + empty.join('\n')).toEqual([])
    })
  }
})
