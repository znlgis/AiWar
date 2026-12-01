import { describe, expect, it } from 'vitest'
import { listRuleIds, OPS_TASK_LABELS } from '@aiwar/sim'
import { getPack, PACKS } from '../src/packs.js'
import { runPack } from './helpers.js'
import type { DifficultyId } from '@aiwar/sim'

/**
 * 内容层结构不变量：十场战役的数据必须自洽到「引擎换一套读法也不会读到 undefined」的程度。
 *
 * 只从 PACKS（生产装配路径）取证，不绕过 packs.ts 直接 import 各个 data.ts——
 * 这样「战役文件写好了但没注册进 PACKS」「规则没用 registerRules 注册」这类漏配
 * 会在第一条用例就炸出来，而不是等玩家点进那场战役才发现。
 *
 * 断言写成「收集全部违规再一次断言」而不是每条 fail 一次：修数据时想一次看到全貌
 * （十个战役 × 十几类问题），而不是修一条跑一次。
 */

const CAMPAIGN_IDS = [
  'guiling-353bc', 'changping-260bc', 'chibi-208', 'feishui-383', 'suiyang-757',
  'ningyuan-1626', 'siduchishui-1935', 'menglianggu-1947', 'tashan-1948', 'huaihai-1948',
] as const

const DIFFICULTY_IDS: DifficultyId[] = ['hist', 'normal', 'hard', 'hell']

/** meta 里所有给玩家看的必填文案：任何一条为空都会让开局页/档案页露出空块 */
const META_TEXT_FIELDS = [
  'id', 'title', 'subtitle', 'era', 'premise', 'dateLabel', 'startLabel',
  'playerRole', 'background', 'objective', 'infoTip', 'disclaimer',
] as const

/** 引擎认的城邑形态；'road' 是「只有通道意义、不设守军」的节点（赤壁华容道） */
const CITY_KINDS = ['capital', 'city', 'fort', 'port', 'road']
const ARMY_TYPES = ['infantry', 'armor', 'cavalry', 'fleet', 'mixed']
const TERRAIN_KINDS = ['ridge', 'river', 'lake', 'coast', 'pass']

/** 收集所有违规再断言：一次运行看到全部问题，不必修一条跑一遍 */
function failList(): { fails: string[]; fail: (msg: string) => void } {
  const fails: string[] = []
  return { fails, fail: (msg: string) => fails.push(msg) }
}

describe('内容层结构不变量（十战）', () => {
  it('PACKS 与战役目录一一对应，规则全部注册', () => {
    // 顺序也是约定：站点按时间序展示，改顺序会让「默认战役」变成另一场
    expect(PACKS.map(p => p.id)).toEqual([...CAMPAIGN_IDS])
    expect(new Set(PACKS.map(p => p.id)).size).toBe(CAMPAIGN_IDS.length)

    const registered = new Set(listRuleIds())
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      if (pack.engine !== 'ops') fail(pack.id + ' 的 engine 不是 ops')
      if (pack.id !== pack.campaign.meta.id) fail(pack.id + ' 的包 id 与 meta.id 不一致')
      if (pack.rules.id !== pack.campaign.rulesId) fail(pack.id + ' 的 rules.id 与 campaign.rulesId 不一致')
      if (!registered.has(pack.rules.id)) fail(pack.id + ' 的规则没有注册（getRules 会抛错）')
      // UI 与规则必须读同一份难度配置：各拿各的副本迟早会漂移
      if (pack.difficulty !== pack.campaign.difficulty) fail(pack.id + ' 的 pack.difficulty 不是 campaign.difficulty 的同一份')
      if (getPack(pack.id) !== pack) fail(pack.id + ' 用 getPack 取不回同一个对象')
    }
    expect(fails).toEqual([])
    // 回落行为：站点深链传错 id 时必须落到第一场，而不是 undefined 白屏
    expect(getPack('__not_a_campaign__')).toBe(PACKS[0])
  })

  it('站点侧字段齐全：tasks 都是引擎军令，weather 可用，标签非空', () => {
    // pack 是站点直接读的对象（meta/tasks/unitsLabel 等），它比 campaign 多一层搬运，
    // 搬运时漏字段的表现就是界面上一条空标签或一枚点了没反应的军令。
    const TASK_IDS = new Set(Object.keys(OPS_TASK_LABELS))
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      if (!pack.meta.title?.trim()) fail(pack.id + ' pack.meta.title 为空')
      if (!pack.meta.history || pack.meta.history.length === 0) fail(pack.id + ' pack.meta.history 为空')
      if (!pack.unitsLabel?.trim()) fail(pack.id + ' unitsLabel 为空')
      if (!pack.enemyLabel?.trim()) fail(pack.id + ' enemyLabel 为空')
      if (pack.tasks.length === 0) fail(pack.id + ' tasks 为空')
      const taskIds = new Set<string>()
      for (const task of pack.tasks) {
        if (taskIds.has(task.id)) fail(pack.id + ' 军令 id 重复：' + task.id)
        taskIds.add(task.id)
        // 站点把 task.id 交给引擎下单，引擎只认 OpsTask 里的值
        if (!TASK_IDS.has(task.id)) fail(pack.id + ' 军令 ' + task.id + ' 不是引擎认识的 OpsTask')
        if (!task.label?.trim() || task.label === task.id) fail(pack.id + ' 军令 ' + task.id + ' 没有中文标签')
      }

      // 引擎开局取 weather[0]，之后按种子从整个池子里抽；空池会让天气恒为 'clear'
      if (!Array.isArray(pack.campaign.weather) || pack.campaign.weather.length === 0) {
        fail(pack.id + ' weather 为空')
      } else {
        const weatherIds = new Set<string>()
        for (const weather of pack.campaign.weather) {
          if (!weather.id?.trim()) fail(pack.id + ' 有天气 id 为空')
          else if (weatherIds.has(weather.id)) fail(pack.id + ' 天气 id 重复：' + weather.id)
          weatherIds.add(weather.id)
          if (!weather.label?.trim()) fail(pack.id + ' 天气 ' + weather.id + ' 缺 label')
        }
      }
    }
    expect(fails).toEqual([])
  })

  it('meta 必填文案非空，史实档案至少一条', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const meta = pack.campaign.meta
      for (const field of META_TEXT_FIELDS) {
        if (!String(meta[field] ?? '').trim()) fail(pack.id + ' meta.' + field + ' 为空')
      }
      if (!Array.isArray(meta.dossier) || meta.dossier.length === 0) {
        fail(pack.id + ' meta.dossier 为空')
      } else {
        meta.dossier.forEach((entry, i) => {
          if (!entry?.title?.trim()) fail(pack.id + ' dossier[' + i + '].title 为空')
          if (!entry?.text?.trim()) fail(pack.id + ' dossier[' + i + '].text 为空')
        })
      }
    }
    expect(fails).toEqual([])
  })

  it('阵营表覆盖玩家与全部敌方，城邑/部队归属都有阵营', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const campaign = pack.campaign
      const factions = campaign.factions ?? {}
      const factionIds = Object.keys(factions)
      if (factionIds.length < 2) fail(pack.id + ' 阵营少于两个')

      for (const [id, faction] of Object.entries(factions)) {
        if (!faction?.name?.trim()) fail(pack.id + ' 阵营 ' + id + ' 缺 name')
        if (!faction?.short?.trim()) fail(pack.id + ' 阵营 ' + id + ' 缺 short')
        if (!/^#[0-9a-fA-F]{6}$/.test(faction?.color ?? '')) fail(pack.id + ' 阵营 ' + id + ' 的 color 不是 #rrggbb')
      }
      if (!factions[campaign.playerFaction]) fail(pack.id + ' 玩家阵营 ' + campaign.playerFaction + ' 不在 factions 里')

      const enemies = campaign.enemyFactions ?? []
      if (enemies.length === 0) fail(pack.id + ' enemyFactions 为空')
      if (new Set(enemies).size !== enemies.length) fail(pack.id + ' enemyFactions 有重复项')
      for (const enemy of enemies) {
        if (enemy === campaign.playerFaction) fail(pack.id + ' 敌方阵营与玩家阵营相同：' + enemy)
        if (!factions[enemy]) fail(pack.id + ' 敌方阵营 ' + enemy + ' 不在 factions 里')
      }

      for (const city of campaign.cities) {
        if (!factions[city.owner]) fail(pack.id + ' 城邑 ' + city.id + ' 的 owner ' + city.owner + ' 不在 factions 里')
      }
      for (const army of campaign.armies) {
        if (!factions[army.faction]) fail(pack.id + ' 部队 ' + army.id + ' 的 faction ' + army.faction + ' 不在 factions 里')
      }
    }
    expect(fails).toEqual([])
  })

  it('城邑与道路：id 唯一、端点存在、行期合法', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const campaign = pack.campaign
      const cityIds = new Set<string>()
      for (const city of campaign.cities) {
        if (!city.id?.trim()) { fail(pack.id + ' 有城邑 id 为空'); continue }
        if (cityIds.has(city.id)) fail(pack.id + ' 城邑 id 重复：' + city.id)
        cityIds.add(city.id)
        if (!city.name?.trim()) fail(pack.id + ' 城邑 ' + city.id + ' 缺 name')
        if (!CITY_KINDS.includes(city.kind)) fail(pack.id + ' 城邑 ' + city.id + ' 的 kind 不认识：' + city.kind)
        if (!Number.isFinite(city.x) || !Number.isFinite(city.y)) fail(pack.id + ' 城邑 ' + city.id + ' 坐标不是数字')
        if (city.wall < 0) fail(pack.id + ' 城邑 ' + city.id + ' 的 wall 为负')
        if (city.garrison < 0) fail(pack.id + ' 城邑 ' + city.id + ' 的 garrison 为负')
        if (city.grain < 0) fail(pack.id + ' 城邑 ' + city.id + ' 的 grain 为负')
      }

      const roadIds = new Set<string>()
      // 同一对城邑之间允许并存多条路（陆道与水路并存），但 (端点对, kind) 重复通常是复制粘贴
      const roadKeys = new Set<string>()
      for (const road of campaign.roads) {
        if (!road.id?.trim()) { fail(pack.id + ' 有道路 id 为空'); continue }
        if (roadIds.has(road.id)) fail(pack.id + ' 道路 id 重复：' + road.id)
        roadIds.add(road.id)
        if (!cityIds.has(road.from)) fail(pack.id + ' 道路 ' + road.id + ' 的 from 不存在：' + road.from)
        if (!cityIds.has(road.to)) fail(pack.id + ' 道路 ' + road.id + ' 的 to 不存在：' + road.to)
        if (road.from === road.to) fail(pack.id + ' 道路 ' + road.id + ' 是自环')
        if (!Number.isInteger(road.days) || road.days <= 0) fail(pack.id + ' 道路 ' + road.id + ' 的行期不是正整数：' + road.days)
        const key = [road.from, road.to].sort().join('|') + '#' + road.kind
        if (roadKeys.has(key)) fail(pack.id + ' 重复的道路连接：' + key)
        roadKeys.add(key)
      }
    }
    expect(fails).toEqual([])
  })

  it('城邑/道路/部队/决策的 id 跨类不重名', () => {
    // 站点把 id 直接当 v-for key、存档也按 id 索引；跨类重名不会让引擎立刻出错，
    // 但会让「按 id 查是哪类实体」的代码静默取错对象，属于埋雷式隐患。
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const campaign = pack.campaign
      const groups: [string, string[]][] = [
        ['城邑', campaign.cities.map(c => c.id)],
        ['道路', campaign.roads.map(r => r.id)],
        ['部队', campaign.armies.map(a => a.id)],
        ['决策', campaign.decisions.map(d => d.id)],
      ]
      for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const [nameA, idsA] = groups[i]!
          const [nameB, idsB] = groups[j]!
          const shared = idsA.filter(id => idsB.includes(id))
          if (shared.length > 0) fail(pack.id + ' 的' + nameA + '与' + nameB + ' id 重名：' + shared.join(','))
        }
      }
    }
    expect(fails).toEqual([])
  })

  it('部队：id 唯一、驻城存在、兵力与士气在区间内', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const campaign = pack.campaign
      const cityIds = new Set(campaign.cities.map(c => c.id))
      const armyIds = new Set<string>()
      let playerArmies = 0
      let enemyArmies = 0
      for (const army of campaign.armies) {
        if (!army.id?.trim()) { fail(pack.id + ' 有部队 id 为空'); continue }
        if (armyIds.has(army.id)) fail(pack.id + ' 部队 id 重复：' + army.id)
        armyIds.add(army.id)
        if (!army.name?.trim()) fail(pack.id + ' 部队 ' + army.id + ' 缺 name')
        if (!army.commander?.trim()) fail(pack.id + ' 部队 ' + army.id + ' 缺 commander')
        if (!cityIds.has(army.city)) fail(pack.id + ' 部队 ' + army.id + ' 的初始城邑不存在：' + army.city)
        if (!(army.troops > 0) || !Number.isFinite(army.troops)) fail(pack.id + ' 部队 ' + army.id + ' 兵力不是正数：' + army.troops)
        if (army.morale < 0 || army.morale > 100) fail(pack.id + ' 部队 ' + army.id + ' 士气越界：' + army.morale)
        if (army.fatigue < 0 || army.fatigue > 100) fail(pack.id + ' 部队 ' + army.id + ' 疲劳越界：' + army.fatigue)
        if (!(army.training > 0)) fail(pack.id + ' 部队 ' + army.id + ' 训练度不是正数')
        if (army.foodDays < 0) fail(pack.id + ' 部队 ' + army.id + ' 口粮天数为负')
        if (!ARMY_TYPES.includes(army.type)) fail(pack.id + ' 部队 ' + army.id + ' 的兵种不认识：' + army.type)
        if (army.stealth !== undefined && (army.stealth < 0 || army.stealth > 1)) fail(pack.id + ' 部队 ' + army.id + ' 的 stealth 越界：' + army.stealth)
        if (army.faction === campaign.playerFaction) playerArmies++
        else if (campaign.enemyFactions.includes(army.faction)) enemyArmies++
      }
      // 双方都得有兵，否则开局就没有可下的棋
      if (playerArmies === 0) fail(pack.id + ' 玩家没有一支开局部队')
      if (enemyArmies === 0) fail(pack.id + ' 敌方没有一支开局部队')
    }
    expect(fails).toEqual([])
  })

  it('决策节点：id 唯一、选项 ≥3、defaultOption 落在选项内', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const nodeIds = new Set<string>()
      if (pack.campaign.decisions.length === 0) fail(pack.id + ' 没有任何决策节点')
      for (const node of pack.campaign.decisions) {
        if (!node.id?.trim()) { fail(pack.id + ' 有决策节点 id 为空'); continue }
        if (nodeIds.has(node.id)) fail(pack.id + ' 决策节点 id 重复：' + node.id)
        nodeIds.add(node.id)
        if (!node.title?.trim()) fail(pack.id + ' 节点 ' + node.id + ' 缺 title')
        if (!node.prompt?.trim()) fail(pack.id + ' 节点 ' + node.id + ' 缺 prompt')
        if (node.options.length < 3) fail(pack.id + ' 节点 ' + node.id + ' 选项少于 3 个')
        const optionIds = new Set<string>()
        for (const option of node.options) {
          if (!option.id?.trim()) fail(pack.id + ' 节点 ' + node.id + ' 有选项 id 为空')
          else if (optionIds.has(option.id)) fail(pack.id + ' 节点 ' + node.id + ' 选项 id 重复：' + option.id)
          optionIds.add(option.id)
          if (!option.label?.trim()) fail(pack.id + ' 节点 ' + node.id + '/' + option.id + ' 缺 label')
          if (!option.desc?.trim()) fail(pack.id + ' 节点 ' + node.id + '/' + option.id + ' 缺 desc')
        }
        if (!optionIds.has(node.defaultOption)) {
          fail(pack.id + ' 节点 ' + node.id + ' 的 defaultOption 不在选项里：' + node.defaultOption)
        }
      }
    }
    expect(fails).toEqual([])
  })

  it('难度四档齐全，且各项参数按难度单调', () => {
    // 越难：情报越迟/越虚、假报越多、敌军越准、识破佯动越容易、补给越差；
    // 越难：侦察效率越低、决策窗口越短、初始情报质量越低。反过来就是数值写反了。
    const NON_DECREASING = ['intelDelay', 'strengthError', 'falseReportPerTenDays', 'enemyIntelQuality', 'feintBreakChance', 'supplyFactor', 'scoreFactor'] as const
    const NON_INCREASING = ['scoutEfficiency', 'decisionSeconds', 'defaultQuality'] as const
    const { fails, fail } = failList()

    for (const pack of PACKS) {
      const difficulty = pack.campaign.difficulty
      const keys = Object.keys(difficulty)
      if (keys.length !== DIFFICULTY_IDS.length) fail(pack.id + ' 难度档数不是 4：' + keys.join(','))
      for (const id of DIFFICULTY_IDS) {
        const entry = difficulty[id]
        if (!entry) { fail(pack.id + ' 缺难度档 ' + id); continue }
        if (entry.id !== id) fail(pack.id + ' 难度 ' + id + ' 的 id 字段是 ' + entry.id)
        if (!entry.name?.trim()) fail(pack.id + ' 难度 ' + id + ' 缺 name')
        if (!entry.label?.trim()) fail(pack.id + ' 难度 ' + id + ' 缺 label')
        for (const field of [...NON_DECREASING, ...NON_INCREASING]) {
          if (!Number.isFinite(entry[field])) fail(pack.id + ' 难度 ' + id + ' 的 ' + field + ' 不是数字')
        }
        // 难度可以不动分数系数（多数战役是 1），但不能低于 1：低于 1 等于提高难度还白送分
        if (entry.scoreFactor < 1) fail(pack.id + ' 难度 ' + id + ' 的 scoreFactor < 1')
      }
      for (let i = 1; i < DIFFICULTY_IDS.length; i++) {
        const prev = difficulty[DIFFICULTY_IDS[i - 1]!]
        const next = difficulty[DIFFICULTY_IDS[i]!]
        if (!prev || !next) continue
        for (const field of NON_DECREASING) {
          if (next[field] < prev[field]) fail(pack.id + ' ' + field + ' 未随难度递增：' + prev[field] + ' -> ' + next[field])
        }
        for (const field of NON_INCREASING) {
          if (next[field] > prev[field]) fail(pack.id + ' ' + field + ' 未随难度递减：' + prev[field] + ' -> ' + next[field])
        }
      }
    }
    expect(fails).toEqual([])
  })

  it('balance 数值非负，溃退阈值与单日损失上限在合理区间', () => {
    const REQUIRED = [
      'battleIntensity', 'ambushMultiplier', 'routTroopRatio', 'routMorale', 'supplyFactor',
      'maxFoodDays', 'resupplyDays', 'siegeGarrisonLoss', 'siegeGrainLoss', 'desertionPerDay',
    ] as const
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const balance = pack.campaign.balance
      for (const field of REQUIRED) {
        const value = balance[field]
        if (!Number.isFinite(value)) { fail(pack.id + ' balance.' + field + ' 不是数字'); continue }
        if (value < 0) fail(pack.id + ' balance.' + field + ' 为负：' + value)
      }
      // 溃退比例是「剩余兵力/初始兵力」的判据：0 或大于 1 都会让溃退永不/立刻发生
      if (!(balance.routTroopRatio > 0 && balance.routTroopRatio <= 1)) fail(pack.id + ' routTroopRatio 不在 (0,1]：' + balance.routTroopRatio)
      if (balance.routMorale < 0 || balance.routMorale > 100) fail(pack.id + ' routMorale 不在 [0,100]：' + balance.routMorale)
      if (!(balance.supplyFactor > 0)) fail(pack.id + ' supplyFactor 必须为正')
      if (!(balance.maxFoodDays > 0)) fail(pack.id + ' maxFoodDays 必须为正')
      if (!(balance.battleIntensity > 0)) fail(pack.id + ' battleIntensity 必须为正')
      for (const cap of ['attackerLossCap', 'defenderLossCap'] as const) {
        const value = balance[cap]
        if (value === undefined) continue
        if (!(value > 0 && value <= 1)) fail(pack.id + ' ' + cap + ' 不在 (0,1]：' + value)
      }
    }
    expect(fails).toEqual([])
  })

  it('城邑坐标与地形折线都落在地图画布内', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const campaign = pack.campaign
      if (!(campaign.mapWidth > 0) || !(campaign.mapHeight > 0)) {
        fail(pack.id + ' 画布尺寸必须为正：' + campaign.mapWidth + 'x' + campaign.mapHeight)
        continue
      }
      for (const city of campaign.cities) {
        if (city.x < 0 || city.x > campaign.mapWidth || city.y < 0 || city.y > campaign.mapHeight) {
          fail(pack.id + ' 城邑 ' + city.id + ' 越界：(' + city.x + ',' + city.y + ')')
        }
      }
      // terrain 是纯渲染数据，但点跑到画布外就会在地图上画出断线
      for (const shape of campaign.terrain ?? []) {
        if (!TERRAIN_KINDS.includes(shape.kind)) fail(pack.id + ' 地形 ' + (shape.name ?? '?') + ' 的 kind 不认识：' + shape.kind)
        if (!Array.isArray(shape.points) || shape.points.length < 2) fail(pack.id + ' 地形 ' + (shape.name ?? '?') + ' 折线点数不足')
        for (const point of shape.points ?? []) {
          if (!Array.isArray(point) || point.length !== 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
            fail(pack.id + ' 地形 ' + (shape.name ?? '?') + ' 有点不是 [x,y]')
            continue
          }
          if (point[0] < 0 || point[0] > campaign.mapWidth || point[1] < 0 || point[1] > campaign.mapHeight) {
            fail(pack.id + ' 地形 ' + (shape.name ?? '?') + ' 有点越界：(' + point[0] + ',' + point[1] + ')')
          }
        }
      }
    }
    expect(fails).toEqual([])
  })

  it('道路连通：从玩家开局位置能走到每一座城', () => {
    // 起点取「玩家城邑 ∪ 玩家部队驻城」：淮海开局 26 座城全在敌方手里，
    // 玩家只有野战军（见 hostility.test.ts 的支前运力说明），只按城邑取会得到空起点。
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const campaign = pack.campaign
      const adjacency = new Map<string, string[]>()
      for (const city of campaign.cities) adjacency.set(city.id, [])
      // 行军按无向图算：引擎的行军路线也是双向的
      for (const road of campaign.roads) {
        adjacency.get(road.from)?.push(road.to)
        adjacency.get(road.to)?.push(road.from)
      }
      const starts = new Set<string>()
      for (const city of campaign.cities) if (city.owner === campaign.playerFaction) starts.add(city.id)
      for (const army of campaign.armies) if (army.faction === campaign.playerFaction) starts.add(army.city)
      if (starts.size === 0) { fail(pack.id + ' 玩家开局没有任何城邑或部队'); continue }

      const seen = new Set(starts)
      const queue = [...starts]
      while (queue.length > 0) {
        const current = queue.pop()!
        for (const next of adjacency.get(current) ?? []) {
          if (!seen.has(next)) { seen.add(next); queue.push(next) }
        }
      }
      const unreachable = campaign.cities.map(c => c.id).filter(id => !seen.has(id))
      if (unreachable.length > 0) fail(pack.id + ' 有城邑走不到：' + unreachable.join(','))
    }
    expect(fails).toEqual([])
  })
})

describe('引擎 kind 语料覆盖（防止战报出现兜底句）', () => {
  /**
   * 这份清单取自 packages/sim/src/opsEngine.ts 里 narrative.line(kind, ...) / say(..., kind, ...)
   * 的字面量。为什么硬编码而不是去扫源码：内容包测试不该依赖另一个包的文件布局，
   * 引擎新增 kind 时在这里补一行即可；漏补只会让新 kind 少一层保护。
   */
  const ENGINE_KINDS = [
    'battle.start', 'battle.ambush_start', 'battle.rout', 'battle.ambush_win',
    'battle.annihilated', 'battle.draw', 'siege.start', 'siege.fall',
    'supply.low', 'supply.empty', 'supply.threat', 'intel.sighting', 'intel.march',
    'politics.ring', 'politics.feint', 'politics.ferry', 'politics.chase',
    'river.cross', 'opening.situation', 'node.open', 'order.blocked',
  ]

  const PARAMS: Record<string, string> = {
    place: '某地', city: '某城', army: '某军', side: '我军', winner: '我军',
    loser: '敌军', band: '万人', title: '某议', reason: '道路不通',
  }

  it('十战 narrator 对引擎实际发出的 kind 都返回非空文本', () => {
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      for (const kind of ENGINE_KINDS) {
        // salt 决定抽哪一句：池子里的每一句都得能填成完整文本
        for (const salt of [0, 1, 2, 3]) {
          const text = pack.narrative.line(kind, PARAMS, salt)
          if (!text || !text.trim()) fail(pack.id + ' 的 ' + kind + ' 在 salt=' + salt + ' 时抽到空文本')
        }
      }
    }
    expect(fails).toEqual([])
  })

  it('决策回执 key（decision.optN）在每个战役都有语料', () => {
    // 引擎用 narrative.line('decision.' + optionId) 发回执，语料缺 optN 就会落到兜底句，
    // 玩家会看到「方面有新的军情」这种和选择无关的文字。
    const { fails, fail } = failList()
    for (const pack of PACKS) {
      const optionIds = new Set<string>()
      for (const node of pack.campaign.decisions) for (const option of node.options) optionIds.add(option.id)
      for (const optionId of optionIds) {
        const text = pack.narrative.line('decision.' + optionId, { node: '某议', choice: '某策' }, 0)
        if (!text || !text.trim()) fail(pack.id + ' 缺 decision.' + optionId + ' 的语料（选项 id 见 data.ts）')
      }
    }
    expect(fails).toEqual([])
  })

  it('未知 kind 返回空串，交回给引擎的 fallbackText 兜底', () => {
    // 这条契约是 say() 里 narrative.line(...) || fallbackText(...) 的前提：
    // narrator 若对未知 kind 返回 undefined/异常，兜底句就永远不会出现。
    for (const pack of PACKS) {
      expect(pack.narrative.line('no.such.engine.kind', {}, 0)).toBe('')
    }
  })
})

describe('运行时自洽：跑完一局后不出现悬空引用或兜底句', () => {
  /**
   * 结构测试只能证明「数据里写的 id 都存在」，跑一局才能证明「规则里写的 id 都存在」。
   * rules.ts 里散落着大量 state.cities['xxx'] / state.armies['xxx'] 的字面量 id，
   * 拼错不会报错，只会静默跳过一个效果（决策选了没反应、援军永远不来），
   * 所以用「跑完一局的键集合 == data.ts 声明的键集合」来兜住错配。
   */
  const FALLBACK_MARKERS = [
    '方向传来战报：两军接战，胜负未分。',
    '方向有攻城消息。',
    '粮道有警。',
    '方向发现敌军动向。',
    '方面有新的军情。',
  ]

  for (const pack of PACKS) {
    it(pack.id + ' 一局跑完：状态键与数据一致、战报无兜底句', () => {
      const { state } = runPack(pack, { seed: 1 })
      const campaign = pack.campaign
      expect(Object.keys(state.cities).sort()).toEqual(campaign.cities.map(c => c.id).sort())
      expect(Object.keys(state.armies).sort()).toEqual(campaign.armies.map(a => a.id).sort())

      for (const report of state.reports) {
        // 空串或 'undefined' 都说明参数/文案没落到实处
        expect(report.text.trim().length, pack.id + ' 有空白战报：' + JSON.stringify(report)).toBeGreaterThan(0)
        expect(report.text.includes('undefined'), pack.id + ' 战报里出现 undefined：' + report.text).toBe(false)
        // 兜底句说明引擎或规则发出的 kind 在语料里没有对应池子（漏配语料）
        for (const marker of FALLBACK_MARKERS) {
          expect(report.text.includes(marker), pack.id + ' 战报落到兜底句：' + report.text).toBe(false)
        }
      }

      // 伤亡只能记在战役声明过的阵营上；记到别的 key 上说明某处用了错的 faction id
      const known = new Set([campaign.playerFaction, ...campaign.enemyFactions, ...Object.keys(campaign.factions)])
      for (const faction of Object.keys(state.casualties)) {
        expect(known.has(faction), pack.id + ' 伤亡记在未声明的阵营上：' + faction).toBe(true)
      }
    })
  }
})
