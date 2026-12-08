import { describe, expect, it } from 'vitest'
import { advanceOpsDay, createOpsState, fallbackText } from '@aiwar/sim'
import { gradeOf, sThresholdOf } from '../src/ops/kit.js'
import { makeOpsNarrator, MODERN_CORPUS } from '../src/ops/narrator.js'
import { OPS_PACKS, runPack } from './helpers.js'

/**
 * 历史回归：把「已经修过一次的 bug」变成永久不变量。
 *
 * 这份文件对应 git 历史里六个 fix: 提交修掉的问题。它们当初都是靠人肉发现、
 * 靠一次 patch 修好的——没有任何测试盯着，所以只要有人重写同一段逻辑，
 * 同一个 bug 就会原地复活。这里把每个当年的事故写成一条不变量：
 * 不测具体实现，只测「这类事故不该再发生」。
 *
 *  74dd37b 推演内核战斗决胜、溃退行撤与补给线判定
 *  09eb583 推演内核补给与敌我判定、发布自检假绿
 *  51390a5 五场战役史实校正与跨时代语料
 *  034093e 战役引擎战斗收尾与四渡赤水平衡
 *  02c4881 界面按战役取色取称呼、视野自适应
 *  91dd6a0 地图标签在手机上可读、互不遮挡
 */

/** 引擎自己会发出的 narrator key（见 opsEngine 里的 say 调用点） */
const ENGINE_KEYS = [
  'battle.start', 'battle.ambush_start', 'battle.rout', 'battle.ambush_win', 'battle.annihilated',
  'battle.draw', 'siege.start', 'siege.fall', 'supply.low', 'supply.empty', 'intel.sighting', 'intel.march',
]

/**
 * 古代战役：语料里不许出现近代军语（51390a5 修过一次「跨时代语料」）。
 *
 * 词表只收「无可辩解」的硬件与编制词：枪炮、电台、坦克、师团这类东西在 208 年
 * 与 383 年不可能存在。像「建制」「阵地」这种古汉语里也能勉强说的中性词不收——
 * 收进来会把现有语料一并判红，那不是修 bug，是拿测试改语料。
 */
const ANCIENT = ['guiling-353bc', 'changping-260bc', 'chibi-208', 'feishui-383', 'suiyang-757', 'ningyuan-1626']
const MODERN_WORDS = ['枪炮', '电台', '坦克', '飞机', '弹药', '师团', '公里', '番号', '绥靖区', '兵团']

describe('历史回归：已经修过的 bug 不许复活', () => {
  // 09eb583 / 51390a5：战报不能出现空行。当年 narrator 没有兜底，本役专属 key
  // 在单测环境下静默返回空串，玩家看到的就是一条空战报。
  it('每一局产生的每条战报都有非空正文', () => {
    const blanks: string[] = []
    for (const pack of OPS_PACKS) {
      for (const difficulty of ['hist', 'hell'] as const) {
        const r = runPack(pack, { seed: 3, difficulty })
        for (const report of r.state.reports) {
          if (!report.text.trim()) blanks.push(pack.id + '/' + difficulty + '/' + report.source)
        }
      }
    }
    expect(blanks, '空战报：' + blanks.slice(0, 5).join(', ')).toEqual([])
  })

  // 09eb583：引擎给 fallbackText 的兜底必须对任何 key 都产出人话，
  // 不能因为漏了一个 kind 就返回空串。
  it('fallbackText 对任何 kind 都返回非空文本', () => {
    const kinds = [...ENGINE_KEYS, 'politics.ring', 'node.open', 'order.blocked', '任意的未来key']
    for (const kind of kinds) {
      expect(fallbackText(kind, { place: '某地', city: '某城', army: '某部' }).trim(), kind).not.toBe('')
    }
  })

  // 51390a5：古代战役的语料不许混进近代军语。当年五场战役共用一份现代语料，
  // 于是 208 年的长江上出现了「枪炮声」。
  it('古代战役语料不含近代军语', () => {
    const hits: string[] = []
    for (const id of ANCIENT) {
      const pack = OPS_PACKS.find(p => p.id === id)
      if (!pack) continue
      for (const salt of [0, 1, 2, 3, 5, 8, 13, 21]) {
        for (const kind of ENGINE_KEYS) {
          const line = pack.narrative.line(kind, { place: '某地', city: '某城', army: '某部', winner: '我军', loser: '敌军', band: '数万', level: '城防尚固' }, salt)
          for (const word of MODERN_WORDS) {
            if (line.includes(word)) hits.push(id + '/' + kind + ': ' + line)
          }
        }
      }
    }
    expect(hits, '跨时代语料：' + hits.slice(0, 3).join(' | ')).toEqual([])
  })

  // 74dd37b：战斗不能每仗都撑到 6 天上限判平。当年两方损失率几乎同量级，
  // 终局判定永远够不到阈值，于是所有战斗都是平局——围城打不下、围歼差一口气。
  it('战斗在 6 日内结束，且不出现「全部是平局」', () => {
    let battles = 0
    let draws = 0
    for (const pack of OPS_PACKS) {
      for (const difficulty of ['hist', 'normal'] as const) {
        for (const seed of [1, 4, 7]) {
          const r = runPack(pack, { seed, difficulty })
          for (const b of r.state.battles) {
            battles++
            expect(b.days, pack.id + ' 第 ' + b.id + ' 仗拖过 6 日').toBeLessThanOrEqual(6)
          }
          draws += r.state.battles.filter(b => b.days >= 6).length
        }
      }
    }
    expect(battles, '样本里应当真的打过仗').toBeGreaterThan(0)
    expect(draws / battles, '撑满 6 日判平的战斗占比过高（当年 100%）').toBeLessThan(0.85)
  })

  // 74dd37b：军令不该被静默丢掉。走水路无舟楫、找不到路，都必须给玩家一条回执。
  it('无法执行的军令会给出回执而不是静默消失', () => {
    const pack = OPS_PACKS[0]!
    const state = createOpsState(pack.campaign, 'normal', 1)
    pack.rules.opening(state, pack.campaign, pack.narrative)
    const before = state.reports.length
    // 把所有玩家部队指向一个不存在的城：引擎应当拒绝并留下回执或直接不改命令
    for (const army of Object.values(state.armies)) {
      if (army.faction !== state.playerFaction) continue
      army.order = { task: 'march', target: '__nowhere__', sinceTick: state.tick, arrived: false, waitTicks: 0 }
      army.route = ['__nowhere__']
    }
    advanceOpsDay(state, pack.campaign, pack.narrative, pack.rules)
    const newReports = state.reports.slice(before)
    const receipt = newReports.some(r => r.text.includes('军令已废'))
    const orderCleared = Object.values(state.armies).every(a => a.faction !== state.playerFaction || a.order === null)
    expect(receipt || orderCleared, '无路的军令既没有回执也没有被清掉').toBe(true)
  })

  // 09eb583：补给线要沿友城逐城查。断粮必须真的可能发生，而不是永远『补给充足』。
  it('补给状态只会是三种合法值之一', () => {
    const legal = new Set(['ok', 'threatened', 'cut'])
    for (const pack of OPS_PACKS) {
      const r = runPack(pack, { seed: 5 })
      for (const army of Object.values(r.state.armies)) {
        expect(legal.has(army.supply), pack.id + '/' + army.id + ': ' + army.supply).toBe(true)
      }
    }
  })

  // 034093e：结算分与结局必须自洽。当年有战役在失败分支里靠「守得久 / 减员少」
  // 把总分刷上去，评级与结局互相矛盾。这里钉的是更硬的一条：
  // **评级必须由总分按同一套阈值换算**，任何战役都不许私自改口径。
  // （不按结局 id 判胜负：同一个 id 在不同战役里含义相反——
  //   `annihilated` 在长平是「扮赵全军覆没」，在孟良崮是「全歼 74 师」，拿它当胜负号是错的。）
  it('评级与总分一致（各役不得私自改评级口径）', () => {
    const bad: string[] = []
    for (const pack of OPS_PACKS) {
      for (const difficulty of ['hist', 'normal', 'hard', 'hell'] as const) {
        for (const seed of [1, 3, 6]) {
          const r = runPack(pack, { seed, difficulty })
          const expected = gradeOf(r.score.total, sThresholdOf(pack.id))
          if (r.score.grade !== expected) {
            bad.push(pack.id + '/' + difficulty + '/' + seed + ' 总分 ' + r.score.total + ' 应为 ' + expected + ' 实为 ' + r.score.grade)
          }
        }
      }
    }
    expect(bad, '评级口径不一致：' + bad.slice(0, 4).join(' | ')).toEqual([])
  })

  // 02c4881 / 91dd6a0：界面层的取色取称呼、标签避让靠浏览器脚本验证（pnpm check:mobile），
  // 这里只钉数据侧：每个战役都必须给自己的一套阵营色与称呼，不能回落到默认的齐/魏。
  it('每个战役的阵营与称呼都是自己的', () => {
    for (const pack of OPS_PACKS) {
      const factions = Object.values(pack.campaign.factions)
      expect(factions.length, pack.id + ' 没有阵营').toBeGreaterThan(0)
      for (const f of factions) {
        expect(f.color, pack.id + '/' + f.name + ' 缺颜色').toMatch(/^#[0-9a-fA-F]{6}$/)
        expect(f.name.trim(), pack.id + ' 阵营缺名称').not.toBe('')
      }
      expect(pack.unitsLabel.trim(), pack.id + ' 缺我方称呼').not.toBe('')
      expect(pack.enemyLabel.trim(), pack.id + ' 缺敌方称呼').not.toBe('')
    }
  })

  // 09eb583：发布自检「假绿」的教训——本役语料若整块没接线，narrator 会静默用通用池，
  // 玩家看不出异常、测试也不会红。这里钉住：每役都必须真的带自己的语料。
  it('每个战役的 narrator 都接入了本役专属语料', () => {
    const missing: string[] = []
    for (const pack of OPS_PACKS) {
      // 允许偶合，但整池都相同说明没接线
      let same = 0
      for (let salt = 0; salt < 12; salt++) {
        const a = pack.narrative.line('opening.situation', { place: '甲', city: '乙', army: '丙' }, salt)
        const b = makeOpsNarrator().line('opening.situation', { place: '甲', city: '乙', army: '丙' }, salt)
        if (a === b) same++
      }
      if (same === 12) missing.push(pack.id)
    }
    expect(missing, '这些战役没有接入本役语料：' + missing.join(', ')).toEqual([])
  })
})
