import { describe, expect, it } from 'vitest'
import { FINGERPRINT_EXPECTED_ROWS, FINGERPRINT_LINES } from './__golden__/fingerprint.js'
import { allRows } from './fingerprintCases.js'
import { diffFirst } from './fingerprintRow.js'

/**
 * 行为指纹：十役 × 四档难度 × 八 seed = 320 局，逐局记下结局与全部战报。
 *
 * 这份文件是「删代码」的合法证明。重构允许挪动实现、允许抽公共机件、允许把
 * 分支写成表，但不允许改掉任何一局的结果：同一 seed、同一串决策，必须复现
 * 同一结局、同一战报句、同一送达时间、同一日志。
 *
 * 指纹变了就是行为变了。确实该变时（改平衡、改语料），先在 PR 里说明为什么，
 * 再用 UPDATE_GOLDEN=1 跑一次拿到新内容、人工核对差异、替换 __golden__/fingerprint.ts。
 */
describe('行为指纹（十战 × 四档 × 八 seed）', () => {
  it('每一局的结局与战报都与 golden 逐字一致', () => {
    const actual = allRows()
    expect(actual.length, '指纹行数应恒为 ' + FINGERPRINT_EXPECTED_ROWS).toBe(FINGERPRINT_EXPECTED_ROWS)
    if (actual.join('\n') !== FINGERPRINT_LINES.join('\n')) {
      throw new Error('行为指纹变了：\n' + diffFirst(FINGERPRINT_LINES, actual))
    }
  }, 120000)
})
