import { describe, expect, it } from 'vitest'
import { advanceOpsDay, createOpsState, resolveOpsNode } from '@aiwar/sim'
import { OPS_PACKS } from './helpers.js'

/**
 * 运行时结构不变量：静态扫描看不见的那一类错误。
 *
 * integrity.test.ts 钉「数据自洽」（id 引用、必填字段、PACKS 顺序），读对象就能验；
 * decisions.test.ts 钉「每个选项都有可观测后果」，逐选项验一次；
 * 这里钉的是**只有把整局跑完才暴露**的两类问题：
 *
 *   1. 某个声明过的决策节点永远不触发——内容写了、文案也在，玩家一辈子看不到它；
 *   2. 某役在战役上限内结束不了——某个 vars 条件永远不满足，玩家一直点「下一天」。
 *
 * 这两类都不会让编译或结构测试变红，只会在玩家那边表现为「这游戏有点怪」。
 * 它们与行为指纹互不冲突：指纹管「结局与战报逐字不变」，这里管「内容确实能被玩到」。
 */

/** 跑一局，返回触发过哪些决策节点、以及是否终局 */
function play(pack: (typeof OPS_PACKS)[number], seed: number, difficulty: 'hist' | 'normal' | 'hard' | 'hell') {
  const state = createOpsState(pack.campaign, difficulty, seed)
  pack.rules.opening(state, pack.campaign, pack.narrative)
  const fired: string[] = []
  // 节奏扩容后最高难度四渡赤水可到 126 日；160 是留有余量的新兜底。
  for (let day = 0; day < 160; day++) {
    if (state.over) break
    const r = advanceOpsDay(state, pack.campaign, pack.narrative, pack.rules)
    if (r.pendingNode) {
      fired.push(r.pendingNode)
      resolveOpsNode(state, pack.campaign, pack.narrative, pack.rules, r.pendingNode, 'opt1')
    }
  }
  return { fired, over: state.over, tick: state.tick }
}

describe('运行时结构不变量（十役）', () => {
  // ---- 2 & 3. 一次扫描同时回答两件事：节点全都触发得到、每局都能结束 ----
  // 两件事都要跑 320 局，分开写就是把同一批推演做两遍（实测 10s，合并后 5s）。
  // 失败形态一：triggerNode 改条件时把分支写成永远为假（例如 day >= 99 而战役上限 90），
  //   内容还在、文案也写了，但玩家永远看不到它。
  // 失败形态二：某个 vars 条件永远不满足，结局判定进不去，玩家一直点「下一天」。
  it('十役 320 局：声明过的节点全部触发得到，且每局都能在 160 日内终局', () => {
    const never: string[] = []
    const stuck: string[] = []
    const difficultList = ['hist', 'normal', 'hard', 'hell'] as const
    for (const pack of OPS_PACKS) {
      const fired = new Set<string>()
      for (const difficulty of difficultList) {
        for (let seed = 1; seed <= 8; seed++) {
          const r = play(pack, seed, difficulty)
          for (const id of r.fired) fired.add(id)
          if (!r.over) stuck.push(pack.id + '/' + difficulty + '/' + seed + '（跑到第 ' + r.tick + ' 日）')
        }
      }
      for (const node of pack.campaign.decisions) {
        if (!fired.has(node.id)) never.push(pack.id + '/' + node.id)
      }
    }
    expect(never, '这些决策节点永远不触发：' + never.join(', ')).toEqual([])
    expect(stuck, '这些局跑满 160 日仍未终局：' + stuck.slice(0, 5).join(', ')).toEqual([])
  }, 200000)

  // ---- 4. 运行时数据自洽（与 integrity.test.ts 的静态检查互补）----
  // 静态检查读的是源码对象，这里读的是 PACKS 装配后的真值：
  // 万一 packs.ts 装配时传错 campaign（例如把 A 役的规则接到 B 役的数据上），
  // 静态检查看不出来，装配后的 id 对不上会立刻暴露。
  it('PACKS 装配后每役的 rules/campaign/narrative 指向同一役', () => {
    const mismatched: string[] = []
    for (const pack of OPS_PACKS) {
      if (pack.id !== pack.campaign.meta.id) mismatched.push(pack.id + ' ≠ campaign.meta.id ' + pack.campaign.meta.id)
      if (pack.campaign.rulesId !== pack.rules.id) mismatched.push(pack.id + ': rulesId ' + pack.campaign.rulesId + ' ≠ rules.id ' + pack.rules.id)
      if (pack.meta.title !== pack.campaign.meta.title) mismatched.push(pack.id + ': meta.title 与 campaign 不一致')
    }
    expect(mismatched, 'PACKS 装配错配：' + mismatched.join(' | ')).toEqual([])
  })
})
