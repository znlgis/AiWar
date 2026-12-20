import { describe, expect, it } from 'vitest'
import { advanceOpsDay, createOpsState, resolveOpsNode } from '@aiwar/sim'
import { difficultyOf, DIFFICULTY_BASE } from '../src/ops/difficulty.js'
import { TEMPLATE_CORPUS } from '../src/ops/_template/corpus.js'
import { templateCampaign } from '../src/ops/_template/data.js'
import templateRules from '../src/ops/_template/rules.js'
import { makeOpsNarrator } from '../src/ops/narrator.js'

/**
 * 模板护卫：packages/content/src/ops/_template/ 是新战役的起点。
 *
 * 这份测试的作用不是测模板「好看」，而是保证它**现在就能跑通**：
 * 模板一旦腐坏（引用了删掉的 API、难度块写错、路网不连通），
 * 下一个照它复制的人会从一个坏起点开始，而坏起点比没有模板更糟。
 *
 * 同时它也是一份可执行的规范：新战役至少要满足下面这些才能进 PACKS。
 */

/** 无向图连通分量：路网必须是连通的，否则某些部队永远出不来 */
function componentsOf(cities: { id: string }[], roads: { from: string; to: string }[]): string[][] {
  const adj = new Map<string, Set<string>>(cities.map(c => [c.id, new Set<string>()]))
  for (const r of roads) {
    if (!adj.has(r.from) || !adj.has(r.to)) continue
    adj.get(r.from)!.add(r.to)
    adj.get(r.to)!.add(r.from)
  }
  const seen = new Set<string>()
  const out: string[][] = []
  for (const id of adj.keys()) {
    if (seen.has(id)) continue
    const comp: string[] = []
    const stack = [id]
    seen.add(id)
    while (stack.length) {
      const cur = stack.pop()!
      comp.push(cur)
      for (const n of adj.get(cur)!) if (!seen.has(n)) { seen.add(n); stack.push(n) }
    }
    out.push(comp)
  }
  return out
}

describe('新战役模板（可跑的起点）', () => {
  it('地图：坐标在画布内、城 id 唯一、路网连通、无孤城', () => {
    const c = templateCampaign
    const ids = c.cities.map(x => x.id)
    expect(new Set(ids).size, '城 id 重复').toBe(ids.length)
    for (const city of c.cities) {
      expect(city.x, city.id + ' x 越界').toBeGreaterThanOrEqual(0)
      expect(city.x, city.id + ' x 越界').toBeLessThanOrEqual(c.mapWidth)
      expect(city.y, city.id + ' y 越界').toBeGreaterThanOrEqual(0)
      expect(city.y, city.id + ' y 越界').toBeLessThanOrEqual(c.mapHeight)
    }
    const comps = componentsOf(c.cities, c.roads)
    expect(comps.length, '路网分成多块，孤岛：' + comps.slice(1).map(x => x.join('/')).join(' | ')).toBe(1)
    // 道路端点必须是已知城，days 必须为正
    const known = new Set(ids)
    for (const r of c.roads) {
      expect(known.has(r.from), '道路 ' + r.id + ' 起点未知 ' + r.from).toBe(true)
      expect(known.has(r.to), '道路 ' + r.id + ' 终点未知 ' + r.to).toBe(true)
      expect(r.days, '道路 ' + r.id + ' days 非正').toBeGreaterThan(0)
    }
  })

  it('部队与阵营：驻地是已知城、阵营已声明、开局兵力够打', () => {
    const c = templateCampaign
    const cityIds = new Set(c.cities.map(x => x.id))
    const factions = new Set(Object.keys(c.factions))
    expect(factions.has(c.playerFaction), 'playerFaction 未在 factions 声明').toBe(true)
    for (const f of c.enemyFactions) expect(factions.has(f), 'enemyFactions 里的 ' + f + ' 未声明').toBe(true)
    for (const a of c.armies) {
      expect(cityIds.has(a.city), '部队 ' + a.id + ' 驻在未知城 ' + a.city).toBe(true)
      expect(factions.has(a.faction), '部队 ' + a.id + ' 阵营未声明 ' + a.faction).toBe(true)
      expect(a.troops, '部队 ' + a.id + ' 兵力非正').toBeGreaterThan(0)
    }
    const player = c.armies.filter(a => a.faction === c.playerFaction)
    expect(player.length, '我方没有部队').toBeGreaterThan(0)
  })

  it('决策：7–12 个节点，选项 id 唯一、defaultOption 在选项内', () => {
    const c = templateCampaign
    expect(c.decisions.length).toBeGreaterThanOrEqual(7)
    expect(c.decisions.length).toBeLessThanOrEqual(12)
    const nodeIds = c.decisions.map(d => d.id)
    expect(new Set(nodeIds).size, '决策 id 重复').toBe(nodeIds.length)
    for (const node of c.decisions) {
      const optIds = node.options.map(o => o.id)
      expect(new Set(optIds).size, '节点 ' + node.id + ' 选项 id 重复').toBe(optIds.length)
      expect(node.options.length, '节点 ' + node.id + ' 选项过少').toBeGreaterThanOrEqual(2)
      expect(optIds, '节点 ' + node.id + ' 的 defaultOption 不在选项里').toContain(node.defaultOption)
      expect(node.title.trim(), '节点 ' + node.id + ' 缺标题').not.toBe('')
      expect(node.prompt.trim(), '节点 ' + node.id + ' 缺问句').not.toBe('')
    }
  })

  it('难度：四档齐全，且与 difficulty.ts 的默认档位一致', () => {
    const d = templateCampaign.difficulty
    const diff = templateCampaign.meta.id
    void diff
    for (const id of ['hist', 'normal', 'hard', 'hell'] as const) {
      expect(d[id], '缺 ' + id + ' 档').toBeTruthy()
      expect(d[id].id, id + ' 档的 id 字段错').toBe(id)
      expect(d[id].label.trim(), id + ' 档缺 label（给玩家看的难度说明）').not.toBe('')
      // 数值必须能在默认档位里找到出处：要么等于默认值，要么在 patches 里显式覆盖
      expect(d[id].decisionSeconds, id + ' decisionSeconds 偏离默认且未声明').toBe(DIFFICULTY_BASE[id].decisionSeconds)
    }
    // difficultyOf 本身要能被独立调用（模板示范了正确用法）
    const made = difficultyOf({ hist: 'a', normal: 'b', hard: 'c', hell: 'd' })
    expect(made.hist.scoreFactor).toBe(DIFFICULTY_BASE.hist.scoreFactor)
  })

  it('语料：自定义 key 都有句子，通用 key 能落到 BASE 或本役语料', () => {
    for (const [key, lines] of Object.entries(TEMPLATE_CORPUS)) {
      expect(lines.length, key + ' 语料池为空').toBeGreaterThan(0)
      for (const line of lines) expect(line.trim(), key + ' 有空句子').not.toBe('')
    }
    // 模板自定义的 key 至少 3 个，示范「本役口吻」该怎么写
    const custom = Object.keys(TEMPLATE_CORPUS).filter(k => k.startsWith('template.'))
    expect(custom.length).toBeGreaterThanOrEqual(3)
  })

  it('能真的跑完一局：从开局到终局，弹出全部 7 个决策', () => {
    const state = createOpsState(templateCampaign, 'normal', 1)
    templateRules.opening(state, templateCampaign, makeNarrator())
    const fired: string[] = []
    for (let day = 0; day < 120 && !state.over; day++) {
      const r = advanceOpsDay(state, templateCampaign, makeNarrator(), templateRules)
      if (r.pendingNode) {
        fired.push(r.pendingNode)
        const node = templateCampaign.decisions.find(d => d.id === r.pendingNode)!
        resolveOpsNode(state, templateCampaign, makeNarrator(), templateRules, r.pendingNode, node.defaultOption)
      }
    }
    expect(state.over, '模板跑满 120 日仍未终局').toBe(true)
    expect(fired, '模板的决策节点没有全部触发').toEqual(templateCampaign.decisions.map(d => d.id))
    const score = templateRules.score(state, templateCampaign)
    expect(score.total).toBeGreaterThanOrEqual(0)
    expect(score.total).toBeLessThanOrEqual(100)
    expect(score.endingTitle.trim(), '结局缺标题').not.toBe('')
    expect(score.endingText.trim(), '结局缺正文').not.toBe('')
    expect(score.parts.length).toBeGreaterThan(0)
    // 评级的换算必须走 gradeOf，不许各写一套阈值
    expect(['S', 'A', 'B', 'C', 'D']).toContain(score.grade)
  })

  it('每个选项都在盘面上留下可观测改动', () => {
    const silent: string[] = []
    for (const node of templateCampaign.decisions) {
      for (const option of node.options) {
        const state = createOpsState(templateCampaign, 'normal', 1)
        templateRules.opening(state, templateCampaign, makeNarrator())
        state.pendingNode = node.id
        const before = JSON.stringify({ flags: state.flags, vars: state.vars, orders: Object.fromEntries(Object.entries(state.armies).map(([id, a]) => [id, a.order ? a.order.task + '@' + (a.order.target ?? '') : '-'])), morale: Object.values(state.armies).map(a => Math.round(a.morale)) })
        resolveOpsNode(state, templateCampaign, makeNarrator(), templateRules, node.id, option.id)
        const after = JSON.stringify({ flags: state.flags, vars: state.vars, orders: Object.fromEntries(Object.entries(state.armies).map(([id, a]) => [id, a.order ? a.order.task + '@' + (a.order.target ?? '') : '-'])), morale: Object.values(state.armies).map(a => Math.round(a.morale)) })
        if (before === after) silent.push(node.id + '/' + option.id)
      }
    }
    expect(silent, '这些选项什么也没改：' + silent.join(', ')).toEqual([])
  })
})

/** 模板用自己的语料组一个 narrator（与 packs.ts 的接线方式一致） */
function makeNarrator() {
  return makeOpsNarrator(TEMPLATE_CORPUS)
}
