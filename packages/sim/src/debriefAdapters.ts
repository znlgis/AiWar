// 把 ops 引擎的状态接到战报生成器上。
//
// 战报只需要六样东西：势力称呼、双方折损、城邑账本、决策账本、军令账本、日志。
// 这里做那层转换，让 debrief.ts 保持单一入口（只认标准形状，不认引擎）。
// 旧引擎的 debriefForLegacy 已随 legacy 内核一起删除：站点只走 ops 一条路。

import type { OpsCampaign, OpsScore, OpsState } from './opsTypes.js'
import type { Score } from './types.js'
import type { Debrief } from './debrief.js'
import { buildDebrief, type DebriefInput } from './debrief.js'
import { normalizeLedgers } from './ledger.js'

function sumEnemyCasualties(map: Record<string, number>, playerFaction: string): number {
  let total = 0
  for (const [faction, value] of Object.entries(map)) {
    if (faction === playerFaction) continue
    total += value
  }
  return total
}

/** ops 引擎（十场战役共用） */
export function debriefForOps(
  state: OpsState,
  campaign: OpsCampaign,
  score: OpsScore,
  opts: { abandoned?: boolean; playerLabel?: string; enemyLabel?: string } = {},
): Debrief {
  const playerFaction = state.playerFaction
  const factionNames: Record<string, string> = {}
  for (const [id, def] of Object.entries(campaign.factions)) factionNames[id] = def.name
  const cityOwners: Record<string, { name: string; owner: string }> = {}
  for (const city of Object.values(state.cities)) cityOwners[city.id] = { name: city.name, owner: city.owner }
  const playerLabel = opts.playerLabel ?? factionNames[playerFaction] ?? '我军'
  const enemyLabel = opts.enemyLabel ?? (campaign.enemyFactions.map(id => factionNames[id] ?? '敌军').join('、') || '敌军')
  const input: DebriefInput = {
    campaignId: campaign.meta.id,
    playerLabel,
    enemyLabel,
    // OpsScore 就是 Score：这里只补结算页需要的双方称呼，不再做结构搬家
    score: { ...score, sides: { player: playerLabel, enemy: enemyLabel } } satisfies Score,
    endingId: state.endingId,
    tick: state.tick,
    abandoned: opts.abandoned === true,
    ledgers: normalizeLedgers(state),
    casualties: {
      player: state.casualties[playerFaction] ?? 0,
      enemy: sumEnemyCasualties(state.casualties, playerFaction),
    },
    citiesTaken: state.citiesTaken,
    log: state.log,
    departmentNames: factionNames,
    playerFaction,
    cityOwners,
  }
  return buildDebrief(input)
}
