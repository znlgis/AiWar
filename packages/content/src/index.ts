import { guilingCampaign } from './ops/guiling-353bc/data.js'
import guilingRules from './ops/guiling-353bc/rules.js'
import { makeOpsNarrator } from './ops/narrator.js'
import { GUILING_CORPUS } from './ops/guiling-353bc/corpus.js'

// 旧引擎的围魏救赵内容包已迁入 ops（packages/content/src/ops/guiling-353bc/）。
// 这里的导出保持给测试与站点用：默认战役仍是围魏救赵（时间最早、规则最简单）。
export const narrator = makeOpsNarrator(GUILING_CORPUS)
export const corpus = GUILING_CORPUS
export const campaigns = [guilingCampaign]
export const defaultCampaign = guilingCampaign
export { guilingCampaign, guilingRules }
export * from './packs.js'
