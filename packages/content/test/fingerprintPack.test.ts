import { describe, expect, it } from 'vitest'
import { FINGERPRINT_LINES } from './__golden__/fingerprint.js'
import { packRows } from './fingerprintCases.js'
import { diffFirst } from './fingerprintRow.js'

/**
 * 单役指纹校验：只比 golden 里属于指定 pack 的行。
 *
 * 全量指纹在十役并行迁移时会互相干扰（别人的文件改到一半就红灯），
 * 这个用例按 pack 参数只比一役，迁移时用它自证：
 *
 *   PACK=chibi pnpm --filter @aiwar/content test -- fingerprintPack
 *
 * 提交前仍然必须跑 pnpm test（含全量指纹）。
 */
declare const process: { env: Record<string, string | undefined> }
const PACK = process.env.PACK

describe('单役指纹' + (PACK ? '：' + PACK : '（未指定 PACK，跳过）'), () => {
  it('该役 32 局（长平 36 局）的结局与战报与 golden 逐字一致', () => {
    if (!PACK) return
    const expected = FINGERPRINT_LINES.filter(l => l.startsWith(PACK + ' | '))
    const actual = packRows(PACK)
    expect(actual.length, PACK + ' 指纹行数').toBe(expected.length)
    if (actual.join('\n') !== expected.join('\n')) {
      throw new Error(PACK + ' 行为变了：\n' + diffFirst(expected, actual))
    }
  }, 120000)
})
