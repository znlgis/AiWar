import type { OpsState } from '@aiwar/sim'
import type { Pack } from '@aiwar/content'

/** 每个战役一条存档；键前缀沿用 v2，版本号在载荷内递增，旧档可继续读。 */
export const SAVE_PREFIX = 'aiwar.save.v2.'
export const SAVE_VERSION = 3

export interface SavePayload {
  v: typeof SAVE_VERSION
  packId: string
  engine: Pack['engine']
  difficulty: OpsState['difficulty']
  seed: number
  state: OpsState
  savedAt: number
  /** 待决节点的绝对截止时刻（epoch ms）；仅提醒界面，不参与推演判定 */
  deadlineAt?: number | null
}

export type SaveValue = Omit<SavePayload, 'v' | 'packId' | 'engine' | 'difficulty' | 'seed' | 'savedAt'> & {
  v: 2 | 3
  packId?: string
  engine?: string
  difficulty?: string
  seed?: number
  savedAt?: number
}

export function saveKey(packId: string): string { return SAVE_PREFIX + packId }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const names = ['reports', 'traces', 'battles', 'resolvedNodes', 'orders', 'armyOrder', 'log'] as const
const maps = ['cities', 'armies', 'flags', 'vars', 'casualties'] as const

/** 构建当前对局的存档。来源战役与难度取自状态本身，不取自标题页当前选择。 */
export function createSavePayload(pack: Pick<Pack, 'id' | 'engine'>, state: OpsState, deadlineAt: number | null = null, savedAt = Date.now()): SavePayload {
  return { v: SAVE_VERSION, packId: pack.id, engine: pack.engine, difficulty: state.difficulty, seed: state.seed, state, savedAt, deadlineAt }
}

/** 在写回/启动前检查可读性。失败只返回原因，绝不改写现有存档。 */
export function parseSave(raw: string | null | undefined, pack: Pick<Pack, 'id' | 'engine' | 'difficulty' | 'campaign'>): { ok: true; payload: SavePayload } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, error: '没有可继续的存档' }
  let data: unknown
  try { data = JSON.parse(raw) } catch { return { ok: false, error: '存档不是有效的 JSON' } }
  if (!isRecord(data)) return { ok: false, error: '存档格式不正确' }
  if (data.v !== 2 && data.v !== 3) return { ok: false, error: '存档版本不受支持' }
  if (data.packId !== undefined && data.packId !== pack.id) return { ok: false, error: '存档属于另一场战役' }
  if (data.engine !== undefined && data.engine !== pack.engine) return { ok: false, error: '存档引擎与当前版本不匹配' }
  const state = data.state
  if (!isRecord(state)) return { ok: false, error: '存档缺少对局状态' }
  if (state.campaignId !== pack.id) return { ok: false, error: '对局状态与战役不匹配' }
  const difficulty = (data.difficulty ?? state.difficulty) as OpsState['difficulty'] | undefined
  if (typeof difficulty !== 'string' || !Object.prototype.hasOwnProperty.call(pack.difficulty, difficulty)) return { ok: false, error: '存档难度无效' }
  if (state.difficulty !== undefined && state.difficulty !== difficulty) return { ok: false, error: '存档难度与对局状态不一致' }
  const seed = data.seed ?? state.seed
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) return { ok: false, error: '存档种子无效' }
  if (state.seed !== undefined && state.seed !== seed) return { ok: false, error: '存档种子与对局状态不一致' }
  if (!Number.isSafeInteger(state.tick) || (state.tick as number) < 0) return { ok: false, error: '存档日序无效' }
  if (typeof state.over !== 'boolean') return { ok: false, error: '存档缺少终局状态' }
  if (state.pendingNode !== null && typeof state.pendingNode !== 'string') return { ok: false, error: '存档待决节点无效' }
  if (typeof state.pendingNode === 'string' && !pack.campaign.decisions.some(n => n.id === state.pendingNode) && !(isRecord(state.memoNodes) && isRecord(state.memoNodes[state.pendingNode]))) {
    return { ok: false, error: '存档引用了不存在的决策节点' }
  }
  const pendingNode = isRecord(state.memoNodes) && typeof state.pendingNode === 'string' ? state.memoNodes[state.pendingNode] : pack.campaign.decisions.find(n => n.id === state.pendingNode)
  if (pendingNode !== undefined && (!isRecord(pendingNode) || !Array.isArray(pendingNode.options) || pendingNode.options.length === 0)) {
    return { ok: false, error: '存档待决节点没有可用选项' }
  }
  for (const key of names) if (!Array.isArray(state[key])) return { ok: false, error: '存档状态缺少 ' + key }
  for (const key of maps) if (key !== 'casualties' && !isRecord(state[key])) return { ok: false, error: '存档状态缺少 ' + key }
  const armies = state.armies as Record<string, unknown>
  for (const id of state.armyOrder as unknown[]) {
    const a = typeof id === 'string' ? armies[id] : undefined
    if (!isRecord(a) || !isRecord(a.pos) || typeof a.faction !== 'string') return { ok: false, error: '存档部队数据不完整' }
  }
  for (const def of pack.campaign.cities) if (!isRecord((state.cities as Record<string, unknown>)[def.id])) return { ok: false, error: '存档城邑数据不完整' }
  const deadlineAt = typeof data.deadlineAt === 'number' && Number.isFinite(data.deadlineAt) ? data.deadlineAt : null
  return { ok: true, payload: { v: SAVE_VERSION, packId: pack.id, engine: pack.engine, difficulty, seed, state: state as unknown as OpsState, savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0, deadlineAt } }
}
