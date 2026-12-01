// 推演内核的公共类型契约。content 与 UI 只依赖这一层。
//
// 十战统一之后只剩 ops 一条引擎路径：这里保留的是「战役数据 + 战报 + 结算页」三者
// 共用的形状。旧引擎的 Campaign/GameState/ArmyState 等结构随实现一起删除——
// 留着它们只会诱使后来者再往第二条状态机上写代码。
import type { BattleRecord, CityRecord, ChoiceRecord, OrderRecord } from './ledger.js'

// 战役自定义阵营：围魏救赵用 qi/wei/...，新战役可用 red/kmt/... 等任意字符串
export type FactionId = string
export type DifficultyId = 'hist' | 'normal' | 'hard' | 'hell'

export type SourceId = 'scout' | 'border' | 'deserter' | 'merchant' | 'envoy' | 'court' | 'counsel' | 'note'
export type Confidence = 'high' | 'mid' | 'low'

export interface Report {
  id: string
  tick: number
  arriveTick: number
  source: SourceId
  place: string
  confidence: Confidence
  text: string
  important: boolean
}

export interface Trace {
  armyId: string
  faction: FactionId
  place: string
  city?: string
  road?: string
  seenTick: number
  band: string
  confidence: Confidence
}

/**
 * 地图上的地形要素（山系、河流、湖泊、海岸、关隘）。
 * 纯渲染数据，不参与推演：加它不会改变任何一局的胜负，只是让地图不再只有点和线。
 */
export interface MapTerrain {
  kind: 'ridge' | 'river' | 'lake' | 'coast' | 'pass'
  name?: string
  /** 折线点列（画布坐标）。lake/coast 为闭合面，其余为线 */
  points: [number, number][]
  /** 线宽档位，缺省按 kind 决定 */
  weight?: 1 | 2 | 3
}

export interface Difficulty {
  id: DifficultyId
  name: string
  label: string
  intelDelay: number
  strengthError: number
  falseReportPerTenDays: number
  scoutEfficiency: number
  enemyIntelQuality: number
  feintBreakChance: number
  decisionSeconds: number
  supplyFactor: number
  scoreFactor: number
  defaultQuality: number
}

export interface DecisionOptionDef {
  id: string
  label: string
  desc: string
  hint?: string
  recommended?: boolean
}

export interface DecisionNodeDef {
  id: string
  title: string
  prompt: string
  options: DecisionOptionDef[]
  defaultOption: string
}

export interface ScorePart {
  key: string
  label: string
  value: number
  max: number
  note: string
}

/**
 * 结算分数：ops 引擎与战报生成器的唯一分数类型。
 * 曾经同时存在 Score 与结构几乎相同的 OpsScore，两处各自演进、还得靠强转接缝；
 * 现在以本类型为真源，OpsScore 只是它的别名（见 opsTypes.ts）。
 */
export interface Score {
  grade: 'S' | 'A' | 'B' | 'C' | 'D'
  /** 结算页展示的双方称呼，缺省用齐/魏 */
  sides?: { player: string; enemy: string }
  total: number
  parts: ScorePart[]
  endingId: string
  endingTitle: string
  endingText: string
  deviation: string
  highlights?: { label: string; value: string }[]
  lines?: string[]
}
