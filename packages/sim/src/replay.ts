// 离线战史回放：只保存战役标识、难度、种子与玩家动作，读取时用同一内核重演。
// 不保存每帧快照，不访问存储/网络/DOM，也不参与正常推演的判定。
import type { DifficultyId, Score } from './types.js'
import type {
  OpsCampaign, OpsNarrative, OpsRules, OpsState, ReplayAction,
} from './opsTypes.js'
import { advanceOpsDay, canIssueOpsOrder, createOpsState, issueOpsOrder, resolveOpsNode, timeoutOpsNode } from './opsEngine.js'

export const REPLAY_FORMAT = 'aiwar-replay'
export const REPLAY_VERSION = 1
export const MAX_REPLAY_ACTIONS = 2000

export interface ReplayCode {
  kind: typeof REPLAY_FORMAT
  v: typeof REPLAY_VERSION
  packId: string
  difficulty: DifficultyId
  seed: number
  actions: ReplayAction[]
  /** 整局结束后的状态摘要，用于识别规则版本漂移或回放码被改动 */
  digest: string
  abandoned?: boolean
}

export interface ReplayFrame {
  index: number
  tick: number
  action: ReplayAction | null
  /** 这一步结束后的完整状态副本 */
  state: OpsState
}

export interface ReplayResult {
  ok: boolean
  frames: ReplayFrame[]
  digest: string
  score: Score | null
  error?: string
  failedAt?: number
}

const DIFFICULTIES = new Set<DifficultyId>(['hist', 'normal', 'hard', 'hell'])
const TASKS = new Set(['march', 'hold', 'feint', 'assault', 'ambush', 'pursue', 'retreat', 'rest', 'forage', 'scout', 'cross', 'defect', 'strike'])

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 旧存档没有回放与证据字段，读入时按空数组兜底，不参与判定。 */
export function normalizeOpsTelemetry(state: OpsState): OpsState {
  if (!Array.isArray(state.replayLog)) {
    state.replayLog = []
    // 只是补空数组会让旧存档在继续游玩后生成「只有后半段动作」的回放码，
    // 重演必然失配。记住日志不完整，禁止生成/展示会误导人的回放。
    state.replayIncomplete = true
  }
  if (!Array.isArray(state.evidenceLog)) state.evidenceLog = []
  if (!Array.isArray(state.intelLeads)) state.intelLeads = []
  return state
}

/** 稳定键序序列化，保证同一对象在不同键插入顺序下摘要一致。 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']'
  const obj = value as Record<string, unknown>
  return '{' + Object.keys(obj).sort().filter(k => obj[k] !== undefined).map(k => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}'
}

function fnv(text: string, seed: number): string {
  let h = seed
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * 状态摘要：排除两份只增日志，因为重演时它们按设计不重复追加。
 * 摘要用于发现重演漂移，不是密码学签名，也不承载任何秘密。
 */
export function digestOpsState(state: OpsState): string {
  const { replayLog: _r, evidenceLog: _e, ...rest } = state
  const text = stableStringify(rest)
  return fnv(text, 2166136261) + fnv(text, 84696351)
}

function validAction(raw: unknown): raw is ReplayAction {
  if (!raw || typeof raw !== 'object') return false
  const a = raw as Record<string, unknown>
  if (a.kind === 'day' || a.kind === 'timeout') return true
  if (a.kind === 'choice') {
    return typeof a.nodeId === 'string' && a.nodeId.length > 0 && typeof a.optionId === 'string' && a.optionId.length > 0
  }
  if (a.kind === 'order') {
    return typeof a.task === 'string' && TASKS.has(a.task) && Array.isArray(a.armyIds) && a.armyIds.length > 0 &&
      a.armyIds.length <= 64 && a.armyIds.every(id => typeof id === 'string' && id.length > 0) &&
      (a.target === undefined || typeof a.target === 'string')
  }
  return false
}

/** 生成可分享的回放码。只包含动作，不含任何私有推演真值。 */
export function makeReplayCode(packId: string, state: OpsState, abandoned = false): ReplayCode {
  if (state.replayIncomplete) throw new Error('这份存档来自旧版本，缺少完整操作记录，无法生成回放')
  const code: ReplayCode = {
    kind: REPLAY_FORMAT,
    v: REPLAY_VERSION,
    packId,
    difficulty: state.difficulty,
    seed: state.seed,
    actions: (state.replayLog ?? []).map(a => clone(a)),
    digest: digestOpsState(state),
  }
  if (abandoned) code.abandoned = true
  return code
}

/** 解析外部文本：拒绝未知版本、过大动作表、非法数值与字段，不抛异常。 */
export function parseReplayCode(text: string | ReplayCode): { ok: true; code: ReplayCode } | { ok: false; error: string } {
  let raw: unknown
  if (typeof text === 'string') {
    const trimmed = text.trim()
    if (!trimmed) return { ok: false, error: '没有可读取的回放码' }
    if (trimmed.length > 1024 * 1024) return { ok: false, error: '回放码过长，无法读取' }
    try { raw = JSON.parse(trimmed) } catch { return { ok: false, error: '这不是有效的回放码（JSON 解析失败）' } }
  } else raw = text
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: '回放码格式不正确' }
  const c = raw as Record<string, unknown>
  if (c.kind !== REPLAY_FORMAT) return { ok: false, error: '不是 AiWar 回放码' }
  if (c.v !== REPLAY_VERSION) return { ok: false, error: '回放码版本不受支持' }
  if (typeof c.packId !== 'string' || !c.packId) return { ok: false, error: '回放码缺少战役标识' }
  if (typeof c.difficulty !== 'string' || !DIFFICULTIES.has(c.difficulty as DifficultyId)) return { ok: false, error: '回放码的难度无效' }
  if (typeof c.seed !== 'number' || !Number.isSafeInteger(c.seed)) return { ok: false, error: '回放码的种子无效' }
  if (!Array.isArray(c.actions) || c.actions.length > MAX_REPLAY_ACTIONS) return { ok: false, error: '回放动作列表无效或过长' }
  if (!c.actions.every(validAction)) return { ok: false, error: '回放动作列表含有无法识别的动作' }
  if (typeof c.digest !== 'string' || !/^[0-9a-f]{16}$/.test(c.digest)) return { ok: false, error: '回放码缺少有效的结果校验值' }
  if (c.abandoned !== undefined && typeof c.abandoned !== 'boolean') return { ok: false, error: '回放码的结束状态无效' }
  const actions = (c.actions as ReplayAction[]).map(a => clone(a))
  return {
    ok: true,
    code: {
      kind: REPLAY_FORMAT, v: REPLAY_VERSION, packId: c.packId, difficulty: c.difficulty as DifficultyId,
      seed: c.seed, actions, digest: c.digest,
      ...(c.abandoned ? { abandoned: true } : {}),
    },
  }
}

export function serializeReplay(code: ReplayCode): string {
  return JSON.stringify(code)
}

/**
 * 在独立的新状态上重放动作，绝不触碰调用方的存档。
 * 帧 0 是开局；之后每个动作在完全成功后追加一帧。任何一步不被内核受理即失败。
 */
export function replayOps(
  campaign: OpsCampaign, narrative: OpsNarrative, rules: OpsRules,
  difficulty: DifficultyId, seed: number, actions: ReplayAction[],
): ReplayResult {
  const state = normalizeOpsTelemetry(createInitial(campaign, narrative, rules, difficulty, seed))
  const frames: ReplayFrame[] = [{ index: 0, tick: state.tick, action: null, state: clone(state) }]
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i]!
    const beforeTick = state.tick
    if (action.kind === 'day') {
      if (state.over || state.pendingNode) return failed(frames, state, i, '战役已结束或尚有定策待处理，不能继续推进')
      advanceOpsDay(state, campaign, narrative, rules, { record: false })
    } else if (action.kind === 'order') {
      if (state.over || state.pendingNode) return failed(frames, state, i, '当前处于定策或已结束，不能下达军令')
      const draft = { task: action.task, armyIds: [...action.armyIds], target: action.target }
      if (canIssueOpsOrder(state, draft)) return failed(frames, state, i, '这条军令在重演时无法下达')
      issueOpsOrder(state, draft, { record: false })
    } else if (action.kind === 'choice') {
      if (!state.pendingNode || state.pendingNode !== action.nodeId) return failed(frames, state, i, '这条决策与重演到的节点不一致')
      const ok = resolveOpsNode(state, campaign, narrative, rules, action.nodeId, action.optionId, { record: false })
      if (!ok) return failed(frames, state, i, '这条决策在重演时无法生效')
    } else {
      if (!state.pendingNode) return failed(frames, state, i, '没有待处理的节点可以逾时')
      const before = state.resolvedNodes.length
      timeoutOpsNode(state, campaign, narrative, rules, { record: false })
      if (state.resolvedNodes.length !== before + 1) return failed(frames, state, i, '逾时决策在重演时无法生效')
    }
    // 一份无效动作即使没改变 tick 也不得伪装成已推进的一日
    if (action.kind === 'day' && state.tick !== beforeTick + 1) return failed(frames, state, i, '这一日未能推进')
    frames.push({ index: i + 1, tick: state.tick, action: clone(action), state: clone(state) })
  }
  let score: Score | null = null
  if (state.over || state.endingId) {
    try { score = rules.score(state, campaign) } catch { return failed(frames, state, actions.length - 1, '无法计算重演局的评分') }
  }
  return { ok: true, frames, digest: digestOpsState(state), score }
}

function createInitial(campaign: OpsCampaign, narrative: OpsNarrative, rules: OpsRules, difficulty: DifficultyId, seed: number): OpsState {
  const state = createOpsState(campaign, difficulty, seed)
  rules.opening(state, campaign, narrative)
  return state
}

function failed(frames: ReplayFrame[], state: OpsState, index: number, reason: string): ReplayResult {
  return { ok: false, frames, digest: digestOpsState(state), score: null, failedAt: index, error: '第 ' + (index + 1) + ' 步：' + reason }
}
