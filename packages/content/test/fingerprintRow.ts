import type { RunResult } from './helpers.js'

/** FNV-1a：把战报正文压成定长串，diff 时看得出「变了」而不刷屏 */
function fnv1a(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

export function fingerprintRow(packId: string, difficulty: string, seed: number, r: RunResult): string {
  const reports = r.state.reports
    .map(x => [x.tick, x.arriveTick, x.source, x.place, x.confidence, x.important ? 1 : 0, x.text].join('\u0001'))
    .join('\u0002')
  return [
    packId,
    difficulty,
    seed,
    r.score.grade,
    String(r.score.total),
    String(r.state.tick),
    String(r.state.endingId ?? r.score.endingId),
    r.score.endingTitle,
    r.decisions.join(','),
    String(r.state.reports.length),
    fnv1a(reports),
    fnv1a(r.state.log.join('\n')),
  ].join(' | ')
}

export function diffFirst(expected: readonly string[], actual: readonly string[], limit = 5): string {
  const out: string[] = []
  for (let i = 0; i < Math.max(expected.length, actual.length); i++) {
    if (expected[i] !== actual[i]) {
      out.push('行 ' + (i + 1) + '\n  期望: ' + (expected[i] ?? '(无)') + '\n  实际: ' + (actual[i] ?? '(无)'))
      if (out.length >= limit) break
    }
  }
  return out.join('\n')
}
