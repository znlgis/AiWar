// 四档难度的公共模板。
//
// 十役的 difficulty 块结构完全一致，差别只在 label 一句话和一两个数值：
// 每份 data.ts 都要把 13 个字段抄四遍，合计近百行重复。抄错的后果还很隐蔽——
// 某一役把 hell 的 decisionSeconds 写成 600，玩家在最高难度就有十分钟慢慢想，
// 而这条不会触发任何测试，只会让「地狱难度」名不副实。
//
// 所以这里给一个工厂：传进去的只有各役真正不同的部分（label 与可选的数值覆盖），
// 其余按史实/普通/困难/地狱的既定档位填好。覆盖用 Partial<Difficulty>，写多少改多少。

import type { Difficulty, DifficultyId } from '@aiwar/sim'

/** 四档难度的默认档位：史实最宽松、地狱最苛刻，中间两档按同一比例递进 */
export const DIFFICULTY_BASE: Record<DifficultyId, Difficulty> = {
  hist: {
    id: 'hist', name: '史实', scoreFactor: 1, label: '', intelDelay: 1, strengthError: 0.2,
    falseReportPerTenDays: 0, scoutEfficiency: 1.3, enemyIntelQuality: 0.8, feintBreakChance: 0.05,
    decisionSeconds: 120, supplyFactor: 0.9, defaultQuality: 0.9,
  },
  normal: {
    id: 'normal', name: '普通', scoreFactor: 1.0, label: '', intelDelay: 2, strengthError: 0.35,
    falseReportPerTenDays: 0.5, scoutEfficiency: 1.0, enemyIntelQuality: 1.0, feintBreakChance: 0.2,
    decisionSeconds: 100, supplyFactor: 1.0, defaultQuality: 0.65,
  },
  hard: {
    id: 'hard', name: '困难', scoreFactor: 1, label: '', intelDelay: 3, strengthError: 0.5,
    falseReportPerTenDays: 1.2, scoutEfficiency: 0.8, enemyIntelQuality: 1.2, feintBreakChance: 0.4,
    decisionSeconds: 80, supplyFactor: 1.1, defaultQuality: 0.35,
  },
  hell: {
    id: 'hell', name: '地狱', scoreFactor: 1, label: '', intelDelay: 4, strengthError: 0.65,
    falseReportPerTenDays: 2, scoutEfficiency: 0.65, enemyIntelQuality: 1.4, feintBreakChance: 0.6,
    decisionSeconds: 60, supplyFactor: 1.25, defaultQuality: 0.1,
  },
}

/** 各役只写自己不同的那几句 label 与个别数值覆盖 */
export type DifficultyPatch = Partial<Record<DifficultyId, Partial<Difficulty>>>

/**
 * 造四档难度：默认档位 + 本役覆盖。
 * label 必须逐档给全，因为它是给玩家看的口径说明，没有合理默认值。
 */
export function difficultyOf(
  labels: Record<DifficultyId, string>,
  patches: DifficultyPatch = {},
): Record<DifficultyId, Difficulty> {
  const ids: DifficultyId[] = ['hist', 'normal', 'hard', 'hell']
  const out = {} as Record<DifficultyId, Difficulty>
  for (const id of ids) {
    out[id] = { ...DIFFICULTY_BASE[id], label: labels[id], ...(patches[id] ?? {}) }
  }
  return out
}
