// 玩家认知的证据档案。只读当前状态，不调用随机数、不改判定变量。
// 这里的一切都来自玩家界面本来就能看到的信息；绝不能把全知真值写进快照。
import type { EvidenceArmy, EvidenceCity, EvidenceSnapshot, OpsArmyState, OpsCampaign, OpsState } from './opsTypes.js'
import { visibleLeads } from './intel.js'

const TASK_TEXT: Record<string, string> = {
  march: '行军', hold: '驻守', feint: '佯动', assault: '强攻', ambush: '设伏', pursue: '追击',
  retreat: '撤退', rest: '休整', forage: '征粮', scout: '侦察', cross: '渡河',
  defect: '策动起义', strike: '突击', envoy: '遣使',
}

function moraleOf(v: number): string {
  return v > 70 ? '振' : v > 45 ? '稳' : v > 25 ? '疲' : '惰'
}

function foodOf(days: number): string {
  return days > 20 ? '足' : days > 8 ? '尚可' : days > 3 ? '将尽' : '已断'
}

function supplyOf(s: string): string {
  return s === 'ok' ? '通' : s === 'threatened' ? '受威胁' : '已断'
}

function bandOf(troops: number, scale: number): string {
  if (troops > 300000 * scale) return '数十万'
  if (troops > 100000 * scale) return '十余万'
  if (troops > 40000 * scale) return '数万'
  if (troops > 10000 * scale) return '万余'
  return '数千'
}

function placeOf(state: OpsState, army: OpsArmyState): string {
  const pos = army.pos
  if (pos.kind === 'city') return state.cities[pos.city]?.name ?? pos.city
  return state.roads.find(r => r.id === pos.road)?.name ?? '路上'
}

/** 在定策结果生效前采集当时玩家可见的局势。纯读取，不改变 state。 */
export function captureEvidence(state: OpsState, campaign: OpsCampaign, nodeId: string): EvidenceSnapshot {
  const node = campaign.decisions.find(d => d.id === nodeId) ?? state.memoNodes?.[nodeId]
  const scale = Math.max(1, Math.max(...campaign.armies.map(a => a.troops)) / 100000)
  const armies: EvidenceArmy[] = state.armyOrder
    .map(id => state.armies[id])
    .filter((a): a is OpsArmyState => !!a && !a.removed && a.faction === state.playerFaction)
    .map(a => ({
      id: a.id,
      name: a.name,
      commander: a.commander,
      troops: bandOf(a.initialTroops, scale),
      morale: moraleOf(a.morale),
      food: foodOf(a.foodDays),
      supply: supplyOf(a.supply),
      task: a.order ? (TASK_TEXT[a.order.task] ?? a.order.task) : '待命',
      place: placeOf(state, a),
    }))
  const cities: EvidenceCity[] = campaign.cities.flatMap(def => {
    const c = state.cities[def.id]
    if (!c || !(c.known || c.owner === state.playerFaction)) return []
    return [{
      id: def.id,
      name: def.name,
      owner: c.owner,
      ownerName: campaign.factions[c.owner]?.name ?? c.owner,
      besieged: c.besieged,
    }]
  })
  return {
    version: 1,
    nodeId,
    nodeTitle: node?.title ?? '',
    prompt: node?.prompt ?? '',
    tick: state.tick + 1,
    takenTick: state.tick,
    weather: campaign.weather.find(w => w.id === state.weather)?.label ?? '晴',
    tokens: state.tokens,
    // 已送达才算看到；未送达的军报不能出现在“当时已知”里
    reports: state.reports.filter(r => r.arriveTick <= state.tick).map(r => ({ ...r })),
    traces: state.traces.filter(t => state.tick - t.seenTick <= 8).map(t => ({ ...t })),
    armies,
    cities,
    intel: visibleLeads(state, campaign),
  }
}

/** 只追加、不触碰随机数与推演状态；返回是否成功写入。 */
export function recordEvidence(state: OpsState, snapshot: EvidenceSnapshot): void {
  ;(state.evidenceLog ?? (state.evidenceLog = [])).push(snapshot)
}

export function evidenceFor(state: OpsState, nodeId: string): EvidenceSnapshot | undefined {
  const log = Array.isArray(state.evidenceLog) ? state.evidenceLog : []
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i]?.nodeId === nodeId) return log[i]
  }
  return undefined
}
