#!/usr/bin/env node
// 新战役脚手架：从结构上消除「加一场战役」的第一步手抄。
//
//   node scripts/new-campaign.mjs <战役目录名> "<战役标题>"
//   例：node scripts/new-campaign.mjs guandu-200 "官渡之战"
//
// 它做三件事：
//   1. 把 packages/content/src/ops/_template 复制成 <战役目录名>
//   2. 把 TEMPLATE_ID 换成战役目录名、把占位标题换掉
//   3. 打印需要手工完成的两步（挂 PACKS、补档案），不做任何自动注册
//
// 为什么不自动改 packs.ts：注册会让新战役立刻进入 PACKS、进而进入 320 局指纹与
// 十役平衡测试。一个只写着占位文案的战役混进去，等于给整套回归引入一条「假真实」的数据。
// 注册这一步必须由人来做，且做完要重生成指纹——那是刻意的门槛，不是懒。
//
// 复制出来的文件自带 TODO 清单（见 <战役>/data.ts 头部），改完跑：
//   pnpm --filter @aiwar/content test -- template   # 骨架是否仍然自洽
//   pnpm --filter @aiwar/content test -- invariants # 节点可触发、每局能终局
//   PACK=<战役目录名> pnpm --filter @aiwar/content test -- fingerprintPack

import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const OPS = 'packages/content/src/ops'
const TEMPLATE = join(OPS, '_template')
const PLACEHOLDER_ID = 'TEMPLATE_ID'

const [, , id, title] = process.argv

if (!id || !title) {
  console.error('用法: node scripts/new-campaign.mjs <战役目录名> "<战役标题>"')
  console.error('例:   node scripts/new-campaign.mjs guandu-200 "官渡之战"')
  process.exit(2)
}
if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
  console.error('战役目录名只能用小写字母、数字与连字符（会被当作 pack id 与文件路径）: ' + id)
  process.exit(2)
}
if (existsSync(join(OPS, id))) {
  console.error('目录已存在，不覆盖: ' + join(OPS, id))
  process.exit(2)
}
if (!existsSync(TEMPLATE)) {
  console.error('找不到模板目录: ' + TEMPLATE)
  process.exit(2)
}

const target = join(OPS, id)
cpSync(TEMPLATE, target, { recursive: true })

// 替换文件内容里的占位符
const titleToChinese = (raw) => raw.replace(/模板战役/g, title).replace(/TEMPLATE_ID/g, id)
let touched = 0
for (const file of readdirSync(target)) {
  if (!file.endsWith('.ts')) continue
  const path = join(target, file)
  const before = readFileSync(path, 'utf8')
  const after = titleToChinese(before)
  if (after !== before) {
    writeFileSync(path, after, 'utf8')
    touched++
  }
}

// 自检：模板里不该再残留占位 id
const leftover = []
for (const file of readdirSync(target)) {
  if (!file.endsWith('.ts')) continue
  if (readFileSync(join(target, file), 'utf8').includes(PLACEHOLDER_ID)) leftover.push(file)
}

console.log('已创建 ' + target + '（改了 ' + touched + ' 个文件）')
if (leftover.length) {
  console.error('注意：这些文件里还残留 ' + PLACEHOLDER_ID + '，需要手工替换: ' + leftover.join(', '))
  process.exit(1)
}

// 变量名跟仓库现有约定走：guiling-353bc → guilingRules / guilingPack / GUILING_CORPUS。
// 取 id 的第一段（战役名），去掉后面的年份：guandu-200 → guandu。
const base = id.split('-')[0]
const baseConst = base.toUpperCase().replace(/[^A-Z0-9]/g, '_')
const campaignName = base + 'Campaign'
console.log('')
console.log('接下来三步（脚本刻意不替你做）:')
console.log('')
console.log('1. 挂进 packs.ts —— 加三行 import 与一条注册:')
console.log('     import { ' + campaignName + ' } from \'./ops/' + id + '/data.js\'')
console.log('     import ' + base + 'Rules from \'./ops/' + id + '/rules.js\'')
console.log('     import { ' + baseConst + '_CORPUS } from \'./ops/' + id + '/corpus.js\'')
console.log('   然后在 PACKS 数组里按时间顺序插入:')
console.log('     export const ' + base + 'Pack: OpsPack = opsPack(' + campaignName + ', ' + base + 'Rules, makeOpsNarrator(' + baseConst + '_CORPUS), \'我方称呼\', \'敌方称呼\')')
console.log('   并把 ' + base + 'Pack 加进 PACKS 数组（顺序 = 站点展示顺序，也是默认战役的选取顺序）')
console.log('')
console.log('2. 补内容：城市坐标与道路、部队编制、7–12 个决策节点、史实档案 dossier、本役独有机制')
console.log('')
console.log('3. 跑校验：')
console.log('     pnpm --filter @aiwar/content test -- template')
console.log('     pnpm --filter @aiwar/content test -- invariants')
console.log('     PACK=' + id + ' pnpm --filter @aiwar/content test -- fingerprintPack')
console.log('   最后 pnpm test 全绿再用 UPDATE_GOLDEN=1 重生成指纹')
