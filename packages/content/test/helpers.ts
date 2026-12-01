import type { OpsCampaign, OpsNarrative, OpsRules, OpsScore, OpsState } from '@aiwar/sim'
import { advanceOpsDay, createOpsState, resolveOpsNode } from '@aiwar/sim'
import type { OpsPack } from '../src/packs.js'
import { PACKS } from '../src/packs.js'

/**
 * 每场战役的"史实路线"选项串。
 * - 十战统一之后全部走 ops，节点 id 为 d1..d8（围魏救赵沿用旧 id n1..n7）；
 * - 长平扮赵，史实路线就是赵括出击 → 全军覆没，所以它的断言与其它役相反（见 regression.test.ts）。
 */
export const HISTORIC_PICKS: Record<string, Record<string, string>> = {
  'guiling-353bc': { n1: 'opt1', n2: 'opt3', n3: 'opt2', n4: 'opt1', n5: 'opt2', n6: 'opt1', n7: 'opt2' },
  'changping-260bc': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1', d8: 'opt1' },
  'chibi-208': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1' },
  'feishui-383': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1', d8: 'opt1' },
  'suiyang-757': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1', d8: 'opt1' },
  'ningyuan-1626': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1' },
  'siduchishui-1935': { d1: 'opt1', d2: 'opt2', d3: 'opt1', d4: 'opt1', d5: 'opt2', d6: 'opt2', d7: 'opt2', d8: 'opt1' },
  'menglianggu-1947': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1' },
  'tashan-1948': { d1: 'opt1', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1' },
  'huaihai-1948': { d1: 'opt2', d2: 'opt1', d3: 'opt1', d4: 'opt1', d5: 'opt1', d6: 'opt1', d7: 'opt1', d8: 'opt1' },
}

/** 长平的"持重改写"路线：守住丹河、不换将、不追佯败、求援、固守、夜遁、收容 */
export const CHANGPING_ALTERNATE: Record<string, string> = {
  d1: 'opt1', d2: 'opt2', d3: 'opt2', d4: 'opt3', d5: 'opt3', d6: 'opt2', d7: 'opt3', d8: 'opt2',
}

export interface RunOptions {
  seed?: number
  difficulty?: 'hist' | 'normal' | 'hard' | 'hell'
  picks?: Record<string, string>
  maxDays?: number
}

export interface RunResult {
  pack: OpsPack
  state: OpsState
  score: OpsScore
  decisions: string[]
}

/**
 * 跑一局：用 PACK 自带的 narrative/rules（与生产路径一致），
 * 这样语料接线错误、规则注册遗漏都会在测试里暴露。
 */
export function runPack(pack: OpsPack, opts: RunOptions = {}): RunResult {
  const seed = opts.seed ?? 1
  const difficulty = opts.difficulty ?? 'normal'
  const picks = opts.picks ?? HISTORIC_PICKS[pack.id] ?? {}
  const maxDays = opts.maxDays ?? 120
  const state = createOpsState(pack.campaign, difficulty, seed)
  pack.rules.opening(state, pack.campaign, pack.narrative)
  const decisions: string[] = []
  for (let i = 0; i < maxDays; i++) {
    if (state.over) break
    const r = advanceOpsDay(state, pack.campaign, pack.narrative, pack.rules)
    if (r.pendingNode) {
      const pick = picks[r.pendingNode] ?? 'opt1'
      resolveOpsNode(state, pack.campaign, pack.narrative, pack.rules, r.pendingNode, pick)
      decisions.push(r.pendingNode + ':' + pick)
    }
  }
  return { pack, state, score: pack.rules.score(state, pack.campaign), decisions }
}

/** 三个种子跑史实路线，返回评级最好的一局（S 最佳，D 最差） */
export function bestOfThree(pack: OpsPack, difficulty: 'hist' | 'normal' | 'hard' | 'hell' = 'normal'): RunResult {
  const order = 'SABCD'
  const rows = [1, 2, 3].map(seed => runPack(pack, { seed, difficulty }))
  return rows.reduce((a, b) => (order.indexOf(a.score.grade) <= order.indexOf(b.score.grade) ? a : b))
}

/** 五个种子的平均总分，用于难度梯度回归 */
export function averageTotal(pack: OpsPack, difficulty: 'hist' | 'normal' | 'hard' | 'hell'): number {
  const rows = [11, 12, 13, 14, 15].map(seed => runPack(pack, { seed, difficulty }))
  return rows.reduce((s, r) => s + r.score.total, 0) / rows.length
}

export const OPS_PACKS = PACKS.filter(p => p.engine === 'ops')

void (0 as unknown as OpsCampaign | OpsRules | OpsNarrative)
