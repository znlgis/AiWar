// 新战役模板：最小可跑的规则插件。
//
// 规则要回答六个问题（OpsRules 的六个必需方法）：
//   opening        开局发什么战报、初始化哪些 vars
//   triggerNode    什么时候弹决策（必须能真的弹出来，且不要乱序）
//   applyDecision  每个选项改什么（每个选项都要留下可观测改动）
//   aiTick         敌人每天做什么
//   checkEnd       什么时候结束、结局 id 是什么
//   score          结算分与结局文案（评级用 gradeOf，别自己写阈值）
//
// 通用机件（取部队、行军令、士气/疲劳、vars 累加、语料投递、评级、结局查表）
// 全部从 ../kit.js 取——不要在战役文件里再抄一份，那是本轮重构刚清掉的东西。

import type { OpsNarrative, OpsRules, OpsScore, OpsState, ScorePart } from '@aiwar/sim'
import { armiesOf, clamp } from '@aiwar/sim'
import {
  armyById as army, bump, endState as end, endingOf, fatigueOf, gradeOf, hasNode, living,
  moraleOf, moveToward, playerTroops, saySoft,
} from '../kit.js'
import { TEMPLATE_CORPUS } from './corpus.js'
import { templateCampaign } from './data.js'

/** 本役常量：城 id 与部队 id 集中在这里，改地图时不用满文件找字符串 */
const CONTESTED = 'contested'
const RIVER = 'river'
const ENEMY_HOME = 'enemyHome'
const US_MAIN = 'us-main'
const US_SIDE = 'us-side'
const ENEMY_MAIN = 'enemy-main'
const ENEMY_RESERVE = 'enemy-reserve'

/** 战报统一走本役语料 */
function report(
  state: OpsState, narrative: OpsNarrative, source: Parameters<typeof saySoft>[3],
  place: string, kind: string, params: Record<string, string> = {},
  confidence: 'high' | 'mid' | 'low' = 'mid', delay = 0, important = true,
): void {
  saySoft(state, narrative, TEMPLATE_CORPUS, source, place, kind, params, confidence, delay, important)
}

/** 敌军主力还剩多少人（判断胜负用） */
function enemyStrength(state: OpsState): number {
  return armiesOf(state, 'enemy').reduce((sum, a) => sum + (a.removed ? 0 : a.troops), 0)
}

const rules: OpsRules = {
  id: 'TEMPLATE_ID',

  opening(state, campaign, narrative): void {
    void campaign
    // 初始化 vars：所有本役会读的 vars 都在这里给 0，避免读到 undefined
    state.vars.captured = 0
    state.vars.raidDone = 0
    state.vars.reliefSent = 0
    state.vars.pursued = 0
    report(state, narrative, 'court', '己方都', 'template.opening_plan', {}, 'high', 0, true)
    report(state, narrative, 'scout', '要冲', 'intel.sighting', { place: '要冲', band: '两三万' }, 'mid', 1, true)
  },

  triggerNode(state, campaign): string | null {
    void campaign
    const day = state.tick
    // 严格顺序 + 天数兜底：每个节点都要求前一个已决，否则条件满足时可能乱序弹出
    if (!hasNode(state, 'd1') && day >= 2) return 'd1'
    if (!hasNode(state, 'd2') && hasNode(state, 'd1') && day >= 4) return 'd2'
    if (!hasNode(state, 'd3') && hasNode(state, 'd2') && day >= 6) return 'd3'
    if (!hasNode(state, 'd4') && hasNode(state, 'd3') && (state.vars.reliefSent === 1 || day >= 10)) return 'd4'
    if (!hasNode(state, 'd5') && hasNode(state, 'd4') && day >= 13) return 'd5'
    if (!hasNode(state, 'd6') && hasNode(state, 'd5') && (enemyStrength(state) < 30000 || day >= 18)) return 'd6'
    if (!hasNode(state, 'd7') && hasNode(state, 'd6') && (state.over || day >= 24)) return 'd7'
    return null
  },

  applyDecision(state, campaign, narrative, nodeId, optionId): void {
    void campaign
    switch (nodeId) {
      case 'd1': {
        state.flags.d1 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.flags.aggressive = 1
          moveToward(state, army(state, US_MAIN)!, CONTESTED)
          moraleOf(state, [US_MAIN], 3)
        } else if (optionId === 'opt2') {
          state.flags.defensive = 1
          moraleOf(state, [US_MAIN], 1)
          fatigueOf(state, [US_MAIN], -4)
        } else {
          state.flags.probing = 1
          moveToward(state, army(state, US_SIDE)!, RIVER)
        }
        break
      }
      case 'd2': {
        state.flags.d2 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          moveToward(state, army(state, US_MAIN)!, CONTESTED)
        } else if (optionId === 'opt2') {
          state.vars.flank = 1
          moveToward(state, army(state, US_SIDE)!, RIVER)
          report(state, narrative, 'counsel', '南路', 'template.flank', {}, 'mid', 0, true)
        } else {
          moveToward(state, army(state, US_MAIN)!, CONTESTED)
          moveToward(state, army(state, US_SIDE)!, RIVER)
          state.vars.splitForce = 1
        }
        break
      }
      case 'd3': {
        state.flags.d3 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.vars.raidDone = 1
          moveToward(state, army(state, US_SIDE)!, RIVER)
          const enemy = living(state, ENEMY_MAIN)
          if (enemy) enemy.foodDays = clamp(enemy.foodDays - 4, 0, 30)
          report(state, narrative, 'border', '渡口', 'template.raid', {}, 'high', 1, true)
        } else if (optionId === 'opt2') {
          moraleOf(state, [US_MAIN], 2)
        } else {
          state.vars.foraged = 1
          const main = living(state, US_MAIN)
          if (main) main.foodDays = clamp(main.foodDays + 4, 0, 30)
        }
        break
      }
      case 'd4': {
        state.flags.d4 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.vars.ambush = 1
          const reserve = living(state, ENEMY_RESERVE)
          if (reserve) moveToward(state, reserve, CONTESTED)
          report(state, narrative, 'scout', '要冲', 'template.enemy_relief', {}, 'mid', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.hurrySiege = 1
          const enemy = living(state, ENEMY_MAIN)
          if (enemy) moraleOf(state, [ENEMY_MAIN], -2)
        } else {
          state.flags.retreat = 1
          moveToward(state, army(state, US_MAIN)!, 'march1')
        }
        break
      }
      case 'd5': {
        state.flags.d5 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          fatigueOf(state, [US_MAIN, US_SIDE], -12)
          moraleOf(state, [US_MAIN, US_SIDE], 3)
        } else if (optionId === 'opt2') {
          fatigueOf(state, [US_MAIN, US_SIDE], 8)
          moraleOf(state, [US_MAIN], -1)
        } else {
          fatigueOf(state, [US_MAIN], -8)
          fatigueOf(state, [US_SIDE], 6)
        }
        break
      }
      case 'd6': {
        state.flags.d6 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.vars.pursued = 1
          const enemy = living(state, ENEMY_MAIN)
          if (enemy) moveToward(state, enemy, ENEMY_HOME)
          report(state, narrative, 'border', '要冲', 'template.pursue', {}, 'high', 0, true)
        } else if (optionId === 'opt2') {
          state.vars.holdGround = 1
        } else {
          state.vars.withdraw = 1
          moveToward(state, army(state, US_MAIN)!, 'march1')
        }
        break
      }
      case 'd7': {
        state.flags.d7 = Number(optionId.replace('opt', '')) || 1
        if (optionId === 'opt1') {
          state.vars.pacify = 1
          state.casualties.us = Math.max(0, (state.casualties.us ?? 0) - 500)
        } else if (optionId === 'opt2') {
          const enemy = living(state, ENEMY_MAIN)
          if (enemy) enemy.troops = Math.round(enemy.troops * 0.95)
        } else {
          state.vars.harsh = 1
          moraleOf(state, [US_MAIN, US_SIDE], -3)
        }
        break
      }
      default:
        break
    }
  },

  aiTick(state, campaign, narrative): void {
    void campaign
    // 敌军：第 8 天若还没决战，就从都城发援军；援军到后并入要冲守军
    if (state.tick === 8 && !state.vars.reliefSent) {
      state.vars.reliefSent = 1
      const reserve = living(state, ENEMY_RESERVE)
      if (reserve) moveToward(state, reserve, CONTESTED)
      report(state, narrative, 'scout', '都城', 'template.enemy_relief', {}, 'mid', 1, true)
    }
    const reserve = living(state, ENEMY_RESERVE)
    const contested = state.cities[CONTESTED]
    if (reserve && contested && reserve.pos.kind === 'city' && reserve.pos.city === CONTESTED && reserve.troops > 0) {
      contested.garrison += reserve.troops
      reserve.troops = 0
      reserve.removed = true
    }
    // 敌军守军每日小幅恢复士气（长期围城才有意义）
    const enemy = living(state, ENEMY_MAIN)
    if (enemy && state.tick % 3 === 0) enemy.morale = clamp(enemy.morale + 1, 5, 100)
  },

  checkEnd(state, campaign): void {
    void campaign
    if (state.over) return
    // 三种结局：打下敌方都城 / 敌方主力被打光 / 自己被打光 / 拖到上限
    if (state.cities[ENEMY_HOME]?.owner === 'us') { end(state, 'decisive'); return }
    if (enemyStrength(state) < 4000) { end(state, 'crushed'); return }
    if (playerTroops(state) < 4000) { end(state, 'rout'); return }
    if (state.tick >= 40) end(state, 'stalemate')
  },

  score(state, campaign): OpsScore {
    const enemyHomeTaken = state.cities[ENEMY_HOME]?.owner === 'us'
    const survived = playerTroops(state)
    const parts: ScorePart[] = [
      {
        key: 'objective', label: '战役目标', max: 40,
        value: enemyHomeTaken ? 40 : enemyStrength(state) < 4000 ? 30 : 6,
        note: enemyHomeTaken ? '敌都已下' : enemyStrength(state) < 4000 ? '敌方主力覆灭' : '未达成',
      },
      {
        key: 'preserve', label: '队伍保存', max: 25,
        value: Math.round(clamp(survived / 42000, 0, 1) * 25),
        note: '战后尚存 ' + Math.round(survived / 1000) + ' 千人',
      },
      {
        key: 'raid', label: '断敌粮道', max: 15,
        value: state.vars.raidDone ? 15 : 0,
        note: state.vars.raidDone ? '已袭其转运' : '未断粮道',
      },
      {
        key: 'command', label: '指挥决断', max: 20,
        value: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].filter(id => state.flags[id]).length * 2 + 6,
        note: '已决 ' + ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].filter(id => state.flags[id]).length + '/7',
      },
    ]
    const raw = parts.reduce((sum, p) => sum + p.value, 0)
    const factor = campaign.difficulty[state.difficulty]?.scoreFactor ?? 1
    const total = Math.min(100, Math.round(raw * factor))
    // 失败结局不许靠「守得久」刷分：这里压住上限，评级才不会与结局矛盾
    const capped = state.endingId === 'rout' ? Math.min(total, 30) : state.endingId === 'stalemate' ? Math.min(total, 52) : total
    const endings = {
      decisive: { title: '一战而定', text: '敌军都城陷落，此役分出胜负。' },
      crushed: { title: '歼灭主力', text: '敌军主力被歼，再无力争夺要冲。' },
      rout: { title: '兵败', text: '我军主力溃散，攻势瓦解。' },
      stalemate: { title: '相持未决', text: '两军相持到战役上限，谁也没能一锤定音。' },
    }
    const ending = endingOf(endings, state.endingId, 'stalemate')
    return {
      grade: gradeOf(capped),
      total: capped,
      parts,
      endingId: state.endingId ?? 'stalemate',
      endingTitle: ending.title,
      endingText: ending.text,
      deviation: enemyHomeTaken ? '与史实主线一致。' : '与史实主线存在偏差。',
      highlights: [
        { label: '敌都', value: enemyHomeTaken ? '已下' : '未下' },
        { label: '敌军', value: Math.round(enemyStrength(state) / 1000) + ' 千' },
      ],
      lines: state.log.slice(-8),
    }
  },
}

export default rules
export { rules as templateRules }
