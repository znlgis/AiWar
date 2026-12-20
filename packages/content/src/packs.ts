import type { Difficulty, DifficultyId, OpsCampaign, OpsNarrative, OpsRules } from '@aiwar/sim'
import { registerRules } from '@aiwar/sim'
import { guilingCampaign } from './ops/guiling-353bc/data.js'
import guilingRules from './ops/guiling-353bc/rules.js'
import { GUILING_CORPUS } from './ops/guiling-353bc/corpus.js'
import { changpingCampaign } from './ops/changping-260bc/data.js'
import changpingRules from './ops/changping-260bc/rules.js'
import { CHANGPING_CORPUS } from './ops/changping-260bc/corpus.js'
import { siduCampaign } from './ops/siduchishui/data.js'
import siduRules from './ops/siduchishui/rules.js'
import { SIDU_CORPUS } from './ops/siduchishui/corpus.js'
import { huaihaiCampaign } from './ops/huaihai/data.js'
import huaihaiRules from './ops/huaihai/rules.js'
import { HUAIHAI_CORPUS } from './ops/huaihai/corpus.js'
import { feishuiCampaign } from './ops/feishui/data.js'
import feishuiRules from './ops/feishui/rules.js'
import { FEISHUI_CORPUS } from './ops/feishui/corpus.js'
import { chibiCampaign } from './ops/chibi/data.js'
import chibiRules from './ops/chibi/rules.js'
import { CHIBI_CORPUS } from './ops/chibi/corpus.js'
import { ningyuanCampaign } from './ops/ningyuan-1626/data.js'
import ningyuanRules from './ops/ningyuan-1626/rules.js'
import { NINGYUAN_CORPUS } from './ops/ningyuan-1626/corpus.js'
import { tashanCampaign } from './ops/tashan-1948/data.js'
import tashanRules from './ops/tashan-1948/rules.js'
import { TASHAN_CORPUS } from './ops/tashan-1948/corpus.js'
import { mengliangguCampaign } from './ops/menglianggu-1947/data.js'
import mengliangguRules from './ops/menglianggu-1947/rules.js'
import { MENGLIANGGU_CORPUS } from './ops/menglianggu-1947/corpus.js'
import { suiyangCampaign } from './ops/suiyang-757/data.js'
import suiyangRules from './ops/suiyang-757/rules.js'
import { SUIYANG_CORPUS } from './ops/suiyang-757/corpus.js'
import { makeOpsNarrator, MODERN_CORPUS } from './ops/narrator.js'
import { INTEL_TEXT } from './ops/intelCorpus.js'

export interface TaskOption { id: string; label: string }

export interface PackMeta {
  title: string
  subtitle: string
  era: string
  blurb: string
  dateLabel: string
  startLabel: string
  playerRole: string
  background: string
  objective: string
  infoTip: string
  history: { title: string; text: string }[]
  disclaimer: string
}

/**
 * 战役包只有一种形态：ops 内容包 + 规则插件。
 * 旧引擎（legacy）在 2026-12 的"十战统一"里已下线，这里不再保留 legacy 分支——
 * 类型上有第二个成员，`pack.engine === 'legacy'` 这类判断就会在 UI 里继续分裂，
 * 而内容侧已经没有任何 legacy 战役了。
 */
export interface OpsPack {
  id: string
  engine: 'ops'
  meta: PackMeta
  difficulty: Record<DifficultyId, Difficulty>
  tasks: TaskOption[]
  unitsLabel: string
  enemyLabel: string
  campaign: OpsCampaign
  narrative: OpsNarrative
  rules: OpsRules
}

export type Pack = OpsPack

/** 常规军令：行军/佯动/强攻/设伏/追击/撤退/休整/筹粮/侦察/驻守 */
const COMMON_TASKS: TaskOption[] = [
  { id: 'march', label: '行军' }, { id: 'hold', label: '驻守' },
  { id: 'feint', label: '佯动' }, { id: 'assault', label: '强攻' },
  { id: 'ambush', label: '设伏' }, { id: 'pursue', label: '追击' },
  { id: 'retreat', label: '撤退' }, { id: 'rest', label: '休整' },
  { id: 'forage', label: '筹粮' }, { id: 'scout', label: '侦察' },
]

function tasksFrom(ids: string[]): TaskOption[] {
  const labels: Record<string, string> = {
    march: '行军', hold: '驻守', feint: '佯动', assault: '强攻', ambush: '设伏', pursue: '追击',
    retreat: '撤退', rest: '休整', forage: '筹粮', scout: '侦察', cross: '渡河',
    defect: '策动起义', strike: '突击',
  }
  return ids.map(id => ({ id, label: labels[id] ?? id }))
}

function metaOf(campaign: OpsCampaign): PackMeta {
  const m = campaign.meta
  return {
    title: m.title,
    subtitle: m.subtitle,
    era: m.era,
    blurb: m.premise,
    dateLabel: m.dateLabel,
    startLabel: m.startLabel,
    playerRole: m.playerRole,
    background: m.background,
    objective: m.objective,
    infoTip: m.infoTip,
    history: m.dossier,
    disclaimer: m.disclaimer,
  }
}

function opsPack(
  campaign: OpsCampaign,
  rules: OpsRules,
  narrative: OpsNarrative,
  unitsLabel: string,
  enemyLabel: string,
  taskIds?: string[],
): OpsPack {
  return {
    id: campaign.meta.id,
    engine: 'ops',
    meta: metaOf(campaign),
    difficulty: campaign.difficulty,
    tasks: taskIds ? tasksFrom(taskIds) : COMMON_TASKS,
    unitsLabel,
    enemyLabel,
    // 十役各带一套年代化的待核线索句式；不复制规则对象，只在装配时附上文案。
    campaign: INTEL_TEXT[campaign.meta.id] ? { ...campaign, intelText: INTEL_TEXT[campaign.meta.id] } : campaign,
    narrative,
    rules,
  }
}

export const guilingPack: OpsPack = opsPack(
  guilingCampaign, guilingRules, makeOpsNarrator(GUILING_CORPUS), '齐军', '魏军',
  ['march', 'hold', 'feint', 'assault', 'ambush', 'pursue', 'retreat', 'rest', 'forage', 'scout', 'cross'],
)

export const changpingPack: OpsPack = opsPack(
  changpingCampaign, changpingRules, makeOpsNarrator(CHANGPING_CORPUS), '赵军', '秦军',
  ['march', 'hold', 'feint', 'assault', 'ambush', 'pursue', 'retreat', 'rest', 'forage', 'scout', 'cross'],
)

export const chibiPack: OpsPack = opsPack(
  chibiCampaign, chibiRules, makeOpsNarrator(CHIBI_CORPUS), '联军', '曹军',
  ['march', 'hold', 'feint', 'assault', 'ambush', 'pursue', 'retreat', 'rest', 'forage', 'scout', 'cross'],
)

export const feishuiPack: OpsPack = opsPack(
  feishuiCampaign, feishuiRules, makeOpsNarrator(FEISHUI_CORPUS), '晋军', '秦军',
)

export const suiyangPack: OpsPack = opsPack(
  suiyangCampaign, suiyangRules, makeOpsNarrator(SUIYANG_CORPUS), '唐军', '燕军',
  ['march', 'hold', 'feint', 'assault', 'ambush', 'strike', 'retreat', 'rest', 'forage', 'scout'],
)

export const ningyuanPack: OpsPack = opsPack(
  ningyuanCampaign, ningyuanRules, makeOpsNarrator(NINGYUAN_CORPUS), '明军', '后金军',
  ['march', 'hold', 'assault', 'ambush', 'strike', 'retreat', 'rest', 'forage', 'scout', 'cross'],
)

export const siduchishuiPack: OpsPack = opsPack(
  siduCampaign, siduRules, makeOpsNarrator(SIDU_CORPUS), '红军', '国民党军',
  ['march', 'feint', 'assault', 'ambush', 'retreat', 'rest', 'forage', 'scout', 'cross', 'hold'],
)

export const mengliangguPack: OpsPack = opsPack(
  mengliangguCampaign, mengliangguRules, makeOpsNarrator({ ...MODERN_CORPUS, ...MENGLIANGGU_CORPUS }), '解放军', '国军',
  ['march', 'hold', 'feint', 'assault', 'ambush', 'pursue', 'retreat', 'rest', 'forage', 'scout'],
)

export const tashanPack: OpsPack = opsPack(
  tashanCampaign, tashanRules, makeOpsNarrator({ ...MODERN_CORPUS, ...TASHAN_CORPUS }), '解放军', '国军',
  ['march', 'hold', 'assault', 'ambush', 'strike', 'pursue', 'retreat', 'rest', 'forage', 'scout'],
)

export const huaihaiPack: OpsPack = opsPack(
  huaihaiCampaign, huaihaiRules, makeOpsNarrator({ ...MODERN_CORPUS, ...HUAIHAI_CORPUS }), '解放军', '国民党军',
  ['march', 'hold', 'feint', 'assault', 'ambush', 'pursue', 'retreat', 'rest', 'forage', 'scout', 'strike'],
)

/** 十战按时间顺序排：战国（前 354 / 前 260）→ 三国 → 东晋 → 唐 → 明 → 长征 → 解放战争 */
export const PACKS: Pack[] = [
  guilingPack, changpingPack, chibiPack, feishuiPack, suiyangPack,
  ningyuanPack, siduchishuiPack, mengliangguPack, tashanPack, huaihaiPack,
]

// 规则注册表：生产路径上 getRules() 抛"未注册的战役规则"是历史问题，这里按 pack 注册一遍
// （Map.set 幂等），让 rulesId → 规则 的契约真正可用。
for (const pack of PACKS) registerRules(pack.rules)

export function getPack(id: string): Pack {
  return PACKS.find(p => p.id === id) ?? PACKS[0]!
}
