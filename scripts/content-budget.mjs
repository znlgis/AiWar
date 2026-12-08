#!/usr/bin/env node
// 内容层的「行数账本」：这个仓库的内容规模靠什么撑着，压缩空间在哪。
//
// 用途：每次有人想「精简内容」时，先跑这个脚本再谈可行性。
// 它把 packages/content/src 拆成四份并分别量有效行（去注释、去空行）：
//
//   rules.head    每役的通用机件与常量（kit 迁移后已大幅缩减）
//   rules.apply   每役的 applyDecision 分支本体（每个选项写不同的副作用，没有共享骨架）
//   rules.rest    每役独有的战役机制（围城时钟、风候窗口、疫病、逐日脚本…）
//   data          地图、部队、决策节点文案、难度档位
//   corpus        战报语料池（十役各自的句子）
//   shared        kit.ts / difficulty.ts / narrator.ts / packs.ts
//
// 只有 rules.head 与 shared 是「可以靠抽公用件压掉」的；
// 其余是这场游戏的全部玩法与文案，压行数就等于删内容。
//
// 用法: node scripts/content-budget.mjs [--json]

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const OPS = 'packages/content/src/ops'
// 以 _ 开头的目录是脚手架/模板（例如 _template），不是真实战役，不进账本。
const PACKS = readdirSync(OPS, { withFileTypes: true })
  .filter(d => d.isDirectory() && !d.name.startsWith('_'))
  .map(d => d.name)
  .sort()

/** 有效行：去掉整行注释与空行，块注释整体跳过 */
function eff(lines) {
  let n = 0
  let inBlock = false
  for (const raw of lines) {
    const t = raw.trim()
    if (!t) continue
    if (inBlock) { if (t.includes('*/')) inBlock = false; continue }
    if (t.startsWith('/*')) { if (!t.includes('*/')) inBlock = true; continue }
    if (t.startsWith('//')) continue
    n++
  }
  return n
}

/** 从 OpsRules 对象字面量里切出 applyDecision 的区间 */
function splitRules(src) {
  const lines = src.split('\n')
  const rulesAt = lines.findIndex(l => /^const rules: OpsRules = \{/.test(l))
  if (rulesAt < 0) return { head: eff(lines), apply: 0, rest: 0 }
  const again = lines.findIndex((l, i) => i > rulesAt && /^  applyDecision\(/.test(l))
  // 归因必须完整：head（常量与机件）+ apply（决策分支）+ rest（机制与其他回调）= 整个文件。
  // rest 用「文件总有效行 - head - apply」倒算，否则 const rules 与 applyDecision 之间的
  // 方法块会漏账，各役小计会比真实文件小两百来行。
  if (again < 0) return { head: eff(lines.slice(0, rulesAt)), apply: 0, rest: eff(lines.slice(rulesAt)) }
  let end = lines.length
  for (let i = again + 1; i < lines.length; i++) {
    if (/^  \w+\(/.test(lines[i]) || /^\}\s*$/.test(lines[i])) { end = i; break }
  }
  const head = eff(lines.slice(0, rulesAt))
  const apply = eff(lines.slice(again, end))
  const fileTotal = eff(lines)
  return { head, apply, rest: fileTotal - head - apply }
}

function readLines(p) { return existsSync(p) ? readFileSync(p, 'utf8').split('\n') : [] }

const rows = []
const sum = { head: 0, apply: 0, rest: 0, data: 0, corpus: 0 }
for (const pack of PACKS) {
  const dir = join(OPS, pack)
  const rules = splitRules(existsSync(join(dir, 'rules.ts')) ? readFileSync(join(dir, 'rules.ts'), 'utf8') : '')
  const data = eff(readLines(join(dir, 'data.ts')))
  const corpus = eff(readLines(join(dir, 'corpus.ts')))
  // 历史遗留目录里可能只有 corpus/data 没有 rules
  if (!rules.head && !rules.apply && !rules.rest && !data && !corpus) continue
  rows.push({ pack, ...rules, data, corpus, total: rules.head + rules.apply + rules.rest + data + corpus })
  sum.head += rules.head; sum.apply += rules.apply; sum.rest += rules.rest; sum.data += data; sum.corpus += corpus
}
const shared = eff(readLines(join(OPS, 'kit.ts'))) + eff(readLines(join(OPS, 'difficulty.ts'))) +
  eff(readLines(join(OPS, 'narrator.ts'))) + eff(readLines('packages/content/src/packs.ts')) +
  eff(readLines('packages/content/src/index.ts'))
const total = sum.head + sum.apply + sum.rest + sum.data + sum.corpus + shared

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows, sum, shared, total }, null, 1))
} else {
  const pad = (s, n) => String(s).padEnd(n)
  const num = (s, n) => String(s).padStart(n)
  console.log(pad('战役', 20) + num('机件', 8) + num('决策', 8) + num('机制', 8) + num('数据', 8) + num('语料', 8) + num('合计', 8))
  for (const r of rows) {
    console.log(pad(r.pack, 20) + num(r.head, 8) + num(r.apply, 8) + num(r.rest, 8) + num(r.data, 8) + num(r.corpus, 8) + num(r.total, 8))
  }
  console.log(pad('小计', 20) + num(sum.head, 8) + num(sum.apply, 8) + num(sum.rest, 8) + num(sum.data, 8) + num(sum.corpus, 8) + num(sum.head + sum.apply + sum.rest + sum.data + sum.corpus, 8))
  console.log(pad('公共件', 20) + num('', 48) + num(shared, 8))
  console.log(pad('内容层合计', 20) + num('', 48) + num(total, 8))
  console.log('')
  console.log('可抽公用件的部分：机件 ' + sum.head + ' + 公共件 ' + shared + ' = ' + (sum.head + shared))
  console.log('玩法与文案本体：决策 ' + sum.apply + ' + 机制 ' + sum.rest + ' + 数据 ' + sum.data + ' + 语料 ' + sum.corpus + ' = ' + (sum.apply + sum.rest + sum.data + sum.corpus))
}
