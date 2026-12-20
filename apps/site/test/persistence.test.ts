import { describe, expect, it } from 'vitest'
import { PACKS } from '@aiwar/content'
import { createOpsState } from '@aiwar/sim'
import { createSavePayload, parseSave, saveKey, SAVE_VERSION } from '../src/store/persistence'

const pack = PACKS.find(p => p.id === 'guiling-353bc')!
const make = (overrides: Record<string, unknown> = {}) => {
  const state = createOpsState(pack.campaign, 'normal', 12345)
  return { state, raw: { ...createSavePayload(pack, state, 999999), ...overrides } as Record<string, unknown> }
}
const parse = (raw: Record<string, unknown>) => parseSave(JSON.stringify(raw), pack)

describe('存档校验', () => {
  it('完整存档可往返，保留归属、难度、种子与待决截止时刻', () => {
    const { state, raw } = make()
    const parsed = parse(raw)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.payload).toMatchObject({ v: SAVE_VERSION, packId: pack.id, engine: 'ops', difficulty: 'normal', seed: 12345, deadlineAt: 999999 })
    expect(parsed.payload.state.campaignId).toBe(pack.id)
    expect(saveKey(pack.id)).toBe('aiwar.save.v2.' + pack.id)
    expect(state.tick).toBe(0)
  })

  it('兼容缺可选元数据的 v2，但拒绝错役、错引擎、错难度与损坏状态', () => {
    const { raw } = make({ v: 2, packId: undefined, engine: undefined, savedAt: undefined })
    expect(parse(raw).ok).toBe(true)
    for (const bad of [
      { ...raw, packId: 'chibi-208' }, { ...raw, engine: 'legacy' }, { ...raw, difficulty: 'chaos' },
      { ...raw, v: 1 }, { ...raw, v: 4 }, { ...raw, seed: 1.5 }, { ...raw, seed: 7 },
      { ...raw, state: { ...(raw.state as object), campaignId: 'chibi-208' } },
      { ...raw, state: { ...(raw.state as object), tick: -1 } },
      { ...raw, state: { ...(raw.state as object), cities: {} } },
      { ...raw, state: { ...(raw.state as object), orders: null } },
      { ...raw, state: { ...(raw.state as object), pendingNode: 'no-such-node' } },
      { ...raw, state: { ...(raw.state as object), pendingNode: 'memo-1', memoNodes: { 'memo-1': { id: 'memo-1', options: [] } } } },
    ]) expect(parse(bad).ok, Object.keys(bad).filter(k => JSON.stringify(bad[k]) !== JSON.stringify(raw[k])).join(',') + ' | ' + JSON.stringify(bad).slice(0, 160)).toBe(false)
    expect(parseSave('{bad', pack).ok).toBe(false)
    expect(parseSave(null, pack).ok).toBe(false)
  })
})
