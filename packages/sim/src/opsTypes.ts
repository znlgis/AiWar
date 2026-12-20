// 通用战役引擎类型：支持任意战役（陆战/水战/20世纪战役）复用同一套推演内核。
import type {
  Confidence, DecisionNodeDef, Difficulty, DifficultyId, FactionId, MapTerrain, Report, Score, SourceId, Trace,
} from './types.js'
import type { BattleRecord, CityRecord, ChoiceRecord, OrderRecord } from './ledger.js'

export type OpsTerrain = 'plain' | 'mountain' | 'river' | 'city' | 'water'
export type OpsTroopType = 'infantry' | 'armor' | 'cavalry' | 'fleet' | 'mixed'
export type OpsTask =
  | 'march' | 'hold' | 'feint' | 'assault' | 'ambush' | 'pursue'
  | 'retreat' | 'rest' | 'forage' | 'scout' | 'cross' | 'defect' | 'strike'

export interface OpsCityDef {
  id: string
  name: string
  x: number
  y: number
  owner: FactionId
  /** road：只有通道意义、不设守军的节点（如华容道这类行军路线） */
  kind: 'capital' | 'city' | 'fort' | 'port' | 'road'
  terrain?: OpsTerrain
  garrison: number
  wall: number
  grain: number
}

export interface OpsRoadDef {
  id: string
  from: string
  to: string
  days: number
  kind: 'road' | 'water' | 'river' | 'mountain' | 'rail'
  name?: string
}

export interface OpsArmyDef {
  id: string
  name: string
  faction: FactionId
  commander: string
  troops: number
  type: OpsTroopType
  morale: number
  fatigue: number
  training: number
  foodDays: number
  city: string
  naval?: boolean
  stealth?: number
}

export interface OpsCityState extends OpsCityDef {
  morale: number
  known: boolean
  besieged: boolean
  initialGarrison: number
}

export interface OpsArmyState {
  id: string
  name: string
  faction: FactionId
  commander: string
  troops: number
  initialTroops: number
  type: OpsTroopType
  morale: number
  fatigue: number
  training: number
  foodDays: number
  pos: { kind: 'city'; city: string } | { kind: 'road'; road: string; from: string; to: string; progress: number }
  order: { task: OpsTask; target?: string; sinceTick: number; arrived: boolean; waitTicks: number } | null
  route: string[]
  supply: 'ok' | 'threatened' | 'cut'
  inBattle: string | null
  removed: boolean
  stealth: number
  naval: boolean
  /** 最近一次行进推进的 tick：一天只推进一次，避免主循环调用两次 moveArmies 把路程压缩一半 */
  lastMoveTick?: number
}

export interface OpsOrder {
  id: string
  task: OpsTask
  armyIds: string[]
  target?: string
  issuedTick: number
  arriveTick: number
}

export interface OpsBattle {
  id: string
  place: string
  city?: string
  attackerIds: string[]
  defenderIds: string[]
  days: number
  ambush: boolean
  attackerInitial: number
  defenderInitial: number
  /** 逐日累计折损，供战报结算用；缺失时按 0 处理 */
  attackerLost?: number
  defenderLost?: number
  /** 开战日序；老存档无此字段时由记录处兜底 */
  firstTick?: number
  log: string[]
}

export interface OpsBalance {
  battleIntensity: number
  ambushMultiplier: number
  routTroopRatio: number
  routMorale: number
  supplyFactor: number
  maxFoodDays: number
  resupplyDays: number
  siegeGarrisonLoss: number
  siegeGrainLoss: number
  desertionPerDay: number
  /** 单日攻击方损失上限（占兵力比），用于大兵团攻坚 */
  attackerLossCap?: number
  /** 单日守方损失上限 */
  defenderLossCap?: number
}

export interface OpsCampaignMeta {
  id: string
  title: string
  subtitle: string
  era: string
  premise: string
  dateLabel: string
  startLabel: string
  playerRole: string
  background: string
  objective: string
  infoTip: string
  dossier: { title: string; text: string }[]
  disclaimer: string
}

export interface OpsCampaign {
  meta: OpsCampaignMeta
  /** 战场地形：山系、河流、湖泊、关隘。纯渲染用，不参与推演 */
  terrain?: MapTerrain[]
  playerFaction: FactionId
  enemyFactions: FactionId[]
  factions: Record<string, { name: string; color: string; short: string }>
  mapWidth: number
  mapHeight: number
  cities: OpsCityDef[]
  roads: OpsRoadDef[]
  armies: OpsArmyDef[]
  decisions: DecisionNodeDef[]
  difficulty: Record<DifficultyId, Difficulty>
  balance: OpsBalance
  weather: { id: string; label: string }[]
  rulesId: string
  /** 可选的阶段时长扩充：按难度增加的战役天数（在规则上限与关键节点兜底处生效） */
  pacing?: OpsPacing
  /** 可选的战役专属情报线索句式；缺省用通用句式 */
  intelText?: OpsIntelText
}

/** 每个情报面两条不同说法的线索：属实与不实各用一条 */
export type OpsIntelText = Record<IntelSkill, { confirmed: string; false: string }>

export interface OpsPacing {
  /** 各难度相对基础规则的额外天数（同时用于延后终局上限与部分阶段触发兜底） */
  extraDays: Record<import('./types.js').DifficultyId, number>
  /** 军前机宜短决策间隔（日）；未配置时不触发 */
  memoEvery?: number
}

export interface OpsState {
  campaignId: string
  tick: number
  seed: number
  difficulty: DifficultyId
  playerFaction: FactionId
  cities: Record<string, OpsCityState>
  roads: OpsRoadDef[]
  armies: Record<string, OpsArmyState>
  armyOrder: string[]
  reports: Report[]
  traces: Trace[]
  battles: OpsBattle[]
  pendingNode: string | null
  resolvedNodes: string[]
  orders: OpsOrder[]
  tokens: number
  lastTokenTick: number
  flags: Record<string, number>
  vars: Record<string, number>
  /** 战斗中暂存的玩家行军命令（战后恢复） */
  orderMemory?: Record<string, { task: OpsTask; target?: string; sinceTick: number; arrived: boolean; waitTicks: number }>
  weather: string
  weatherNext: number
  casualties: Record<string, number>
  citiesTaken: string[]
  over: boolean
  endingId: string | null
  log: string[]
  /** 以下四个账本只增不删，供结算页生成战报；旧存档缺省时按空数组处理 */
  battleLog: BattleRecord[]
  cityLog: CityRecord[]
  choiceLog: ChoiceRecord[]
  orderLog: OrderRecord[]
  reportSeq: number
  battleSeq: number
  narrativeSalt: number
  /** 回放操作日志：只记录玩家动作与日推进，不参与任何判定 */
  replayLog: ReplayAction[]
  /** 关键定策前冻结的玩家可见证据，战后用于回看当时依据 */
  evidenceLog: EvidenceSnapshot[]
  /** 待核验的情报线索；每条有隐藏真值与核验方式，见 intel.ts */
  intelLeads?: IntelLead[]
  /** 已生成的军前机宜短决策（不写入 campaign.decisions，动态挂到 pendingNode） */
  memoNodes?: Record<string, DecisionNodeDef>
  /** 军前机宜生成时的情景（food/tired/pressured/calm），保证选项文案与效果一致 */
  memoModes?: Record<string, string>
  /** 下一个军前机宜的触发日；缺省按 campaign.pacing 初始化 */
  nextMemoTick?: number
  /** 旧存档没有操作记录：从这一刻起的动作无法从开局完整重演，明确禁用回放 */
  replayIncomplete?: boolean
}

/** 情报线索的种类：指向不同决策面，而不是重复播报兵力 */
export type IntelSkill = 'reinforce' | 'logistics' | 'weather' | 'morale' | 'intent'

/** 线索的隐藏真值，仅核验回执与战后解密可揭示 */
export type IntelVerdict = 'confirmed' | 'false' | 'unclear'

/** 线索的玩家可见状态 */
export type IntelLeadStatus = 'unverified' | 'confirmed' | 'refuted' | 'expired' | 'inconclusive'

export interface IntelLead {
  id: string
  skill: IntelSkill
  /** 玩家可见的线索表述（不含隐藏真值或精确兵力） */
  text: string
  /** 可被侦察核验的城邑 id（通常为线索指向地） */
  city: string
  place: string
  source: import('./types.js').SourceId
  confidence: import('./types.js').Confidence
  issuedTick: number
  /** 送达日序（tick）；玩家只能在到达后看到 */
  arriveTick: number
  /** 过了这个 tick 仍未核验则过时 */
  expiresTick: number
  status: IntelLeadStatus
  /** 隐藏真值：玩家界面只显示 status，不显示此字段 */
  verdict: IntelVerdict
  /** 核验后的简报（只有核验后才出现在玩家视图） */
  finding?: string
  verifiedTick?: number
}

/** 玩家可见线索：从不携带隐藏判决 verdict，只有显式核验后的 finding 才可公开 */
export type IntelLeadView = Omit<IntelLead, 'verdict'>

/** 回放日志的一条玩家动作。day 表示推进一日，其余对应当次原生入口调用。 */
export type ReplayAction =
  | { kind: 'day' }
  | { kind: 'order'; task: OpsTask; armyIds: string[]; target?: string }
  | { kind: 'choice'; nodeId: string; optionId: string }
  | { kind: 'timeout' }

/** 冻结在定策前的一支部队，仅保存玩家界面本来可见的定性信息 */
export interface EvidenceArmy {
  id: string
  name: string
  commander: string
  troops: string
  morale: string
  food: string
  supply: string
  task: string
  place: string
}

export interface EvidenceCity {
  id: string
  name: string
  owner: string
  ownerName: string
  besieged: boolean
}

/** 定策时的玩家认知快照：不含任何敌军真实兵力、位置或隐藏状态 */
export interface EvidenceSnapshot {
  version: 1
  nodeId: string
  nodeTitle: string
  prompt: string
  /** 决策发生日序（1 起） */
  tick: number
  /** 采集时已推演到的 tick */
  takenTick: number
  weather: string
  tokens: number
  reports: import('./types.js').Report[]
  traces: import('./types.js').Trace[]
  armies: EvidenceArmy[]
  cities: EvidenceCity[]
  /** 到达时玩家可见的待核/已核线索，不含隐藏真值 */
  intel?: IntelLeadView[]
}

export interface OpsHud {
  pressureText: string
  objectiveText: string
  stageText: string
}

/**
 * 分数只有一种形状：就是 types.ts 的 Score。
 * 保留别名只是让 ops 规则的 score() 仍在讲同一个概念，而不是第二套结构；
 * 写成 type 别名而非空接口，免得两边字段各自漂移。
 */
export type OpsScore = Score

export interface OpsRules {
  id: string
  opening(state: OpsState, campaign: OpsCampaign, narrative: OpsNarrative): void
  triggerNode(state: OpsState, campaign: OpsCampaign): string | null
  applyDecision(state: OpsState, campaign: OpsCampaign, narrative: OpsNarrative, nodeId: string, optionId: string): void
  aiTick(state: OpsState, campaign: OpsCampaign, narrative: OpsNarrative): void
  checkEnd(state: OpsState, campaign: OpsCampaign): void
  score(state: OpsState, campaign: OpsCampaign): OpsScore
  onTick?(state: OpsState, campaign: OpsCampaign, narrative: OpsNarrative): void
  onBattleResolved?(state: OpsState, campaign: OpsCampaign, battle: OpsBattle, winner: 'attacker' | 'defender' | 'draw', narrative: OpsNarrative): void
  onCityCaptured?(state: OpsState, campaign: OpsCampaign, city: OpsCityState, by: FactionId, narrative: OpsNarrative): void
  powerMod?(state: OpsState, campaign: OpsCampaign, armyId: string, side: 'attacker' | 'defender'): number
  hud?(state: OpsState, campaign: OpsCampaign): OpsHud
}

export interface OpsNarrative {
  line(kind: string, params: Record<string, string>, salt: number): string
}
