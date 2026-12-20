// @aiwar/sim 的公开导出面：只有 ops 一条引擎路径 + 战报生成 + 共享类型。
//
// 刻意不用 export *：通配导出会把模块内部的实现细节（以及将来的 legacy 残留）
// 一起漏给 content 与 UI，等发现时已经有人依赖上了。这里每一个名字都是契约。

// ---- 共享类型（content / UI / 战报共用） ----
export type {
  Confidence, DecisionNodeDef, DecisionOptionDef, Difficulty, DifficultyId, FactionId,
  MapTerrain, Report, Score, ScorePart, SourceId, Trace,
} from './types.js'

// ---- ops 引擎的类型 ----
export type {
  OpsArmyDef, OpsArmyState, OpsBalance, OpsBattle, OpsCampaign, OpsCampaignMeta, OpsCityDef,
  OpsCityState, OpsHud, OpsNarrative, OpsOrder, OpsRoadDef, OpsRules, OpsScore, OpsState,
  OpsIntelText, OpsPacing, OpsTask, OpsTerrain, OpsTroopType, ReplayAction, EvidenceArmy, EvidenceCity, EvidenceSnapshot,
  IntelLead, IntelLeadStatus, IntelLeadView, IntelSkill, IntelVerdict,
} from './opsTypes.js'

// ---- 旧名字的别名：站点的军令面板仍按 Task / OrderDraft 取类型 ----
// 只做别名不做新结构，避免出现「两份长得一样、语义不同」的军令类型。
export type { OpsOrderDraft as OrderDraft, OpsOrderDraft } from './opsEngine.js'
export type { OpsTask as Task } from './opsTypes.js'

// ---- 账本（只增不删的记录，战报的数据源） ----
export type { BattleRecord, ChoiceRecord, CityRecord, Ledgers, OrderRecord } from './ledger.js'
export {
  emptyLedgers, lossBand, lossSeverity, normalizeLedgers, recordBattle, recordChoice, recordCity, recordOrder,
} from './ledger.js'

// ---- 确定性随机与数值工具 ----
export type { Rng } from './rng.js'
export { clamp, makeRng } from './rng.js'

// ---- 战报与战役分析 ----
export type {
  Debrief, DebriefBattle, DebriefCity, DebriefDecision, DebriefInput, DebriefLine, DebriefMetric, DebriefVerdict,
} from './debrief.js'
export { buildDebrief, debriefToText, verdictOf } from './debrief.js'
export { debriefForOps } from './debriefAdapters.js'

// ---- ops 引擎的推演入口 ----
export {
  addReport, advanceOpsDay, applyOpsOrders, armiesAt, armiesOf, armyPower, canIssueOpsOrder,
  createOpsState, damageArmy, detectBattles, fallbackText, intelTick, isHostile, issueOpsOrder,
  logisticsTick as logisticsTickOps, moveArmies, OPS_TASK_LABELS, playerArmies, resolveOpsNode,
  say, shortestRoute, siegeTick as siegeTickOps, timeoutOpsNode, totalTroops,
} from './opsEngine.js'
export { battleTick as battleTickOps } from './opsEngine.js'

// ---- 情报证据档案与离线回放（只读推演，不参与判定） ----
export { captureEvidence, evidenceFor, recordEvidence } from './evidence.js'
export { compactReports, intelLeadTick, leadSummary, verifyIntelLeads, visibleLeads } from './intel.js'
export { applyMemo, buildMemo, findDecisionNode, maybeQueueMemo, memoInterval, pacedDay, pacingOffset } from './opsPacing.js'
export type { ReplayCode, ReplayFrame, ReplayResult } from './replay.js'
export {
  REPLAY_FORMAT, REPLAY_VERSION, MAX_REPLAY_ACTIONS, digestOpsState, makeReplayCode,
  normalizeOpsTelemetry, parseReplayCode, replayOps, serializeReplay,
} from './replay.js'

// ---- 战役规则注册表（content 在模块加载时登记） ----
export { getRules, listRuleIds, registerRules } from './gameRules.js'
