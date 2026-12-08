import { CHANGPING_ALTERNATE, OPS_PACKS, runPack } from './helpers.js'
import { fingerprintRow } from './fingerprintRow.js'

export const DIFFICULTIES = ['hist', 'normal', 'hard', 'hell'] as const

/** 生成某一役的四档 × 八 seed = 32 行 */
export function packDifficultyRows(packId: string): string[] {
  const pack = OPS_PACKS.find(p => p.id === packId)
  if (!pack) throw new Error('没有这个战役：' + packId)
  const rows: string[] = []
  for (const difficulty of DIFFICULTIES) {
    for (let seed = 1; seed <= 8; seed++) rows.push(fingerprintRow(packId, difficulty, seed, runPack(pack, { seed, difficulty })))
  }
  return rows
}

/**
 * 长平的「持重改写线」四条：唯一与史实线结局相反的战役，单独校验。
 * 顺序契约：它们排在全部 320 行之后（golden 就是这么写的），不要插回长平块里。
 */
export function changpingAlternateRows(): string[] {
  const pack = OPS_PACKS.find(p => p.id === 'changping-260bc')
  if (!pack) return []
  return [1, 2, 3, 4].map(seed => fingerprintRow('changping-260bc', 'alternate', seed, runPack(pack, { seed, picks: CHANGPING_ALTERNATE })))
}

export const ALTERNATE_ROWS = 4

/** 某一役在 golden 里的全部行（长平另加末尾四条改写线） */
export function packRows(packId: string): string[] {
  const rows = packDifficultyRows(packId)
  if (packId === 'changping-260bc') rows.push(...changpingAlternateRows())
  return rows
}

/** 生成全部 324 行：320 局 + 长平四条改写线（末尾） */
export function allRows(): string[] {
  const rows: string[] = []
  for (const pack of OPS_PACKS) rows.push(...packDifficultyRows(pack.id))
  rows.push(...changpingAlternateRows())
  return rows
}
