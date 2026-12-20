// 真机渲染冒烟：验证 Vue 是否真的挂载、地图与战报是否渲染出内容、速度控件是否
// 按 ×1→×2→×4 循环，并收集控制台异常。需要先起预览服务：
//   pnpm build && pnpm preview:toy    # 另一个终端
//   node scripts/smoke-render.mjs     # 本机需有 Edge/Chrome，或设 CHROME 环境变量
import { externalRequests, launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = process.argv[2] ?? 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.PORT ?? 9250)

const page = await launchBrowser({ port: PORT, width: 1280, height: 900 })
let code = 0
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Log.enable')
  await setViewport({ width: 1280, height: 900, mobile: false })
  await navigate(URL_)
  await sleep(2500)

  const mounted = await ev('!!document.querySelector("#app")?.children?.length')
  console.log('mounted:', mounted)
  await shot('smoke-1-title')

  // 进入战役 → 简报 → 推演
  await clickText('开始战役'); await sleep(600)
  await shot('smoke-2-briefing')
  await clickText('开始推演'); await sleep(2500)
  await shot('smoke-3-battle')

  // 速度控件：应为 ×1 → ×2 → ×4 → ×1
  const labels = []
  for (let i = 0; i < 4; i++) {
    labels.push(await ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>/^×[0-9]+$/.test(x.textContent.trim()));return b?b.textContent.trim():"none"})()'))
    await clickText('×')
    await sleep(200)
  }
  console.log('speed labels:', labels.join(' → '))
  const expected = ['×1', '×2', '×4', '×1']
  if (labels.join() !== expected.join()) { console.error('速度控件循环异常，期望 ' + expected.join(' → ')); code = 1 }

  // 地图与战报是否真的渲染了内容
  const shape = await ev('(()=>({svg:!!document.querySelector(".map-svg"), roads:document.querySelectorAll(".map-svg path").length, reports:document.querySelectorAll(".report").length, cities:document.querySelectorAll(".city-label").length}))()')
  console.log('render:', JSON.stringify(shape))
  await shot('smoke-4-battle-later')

  if (mounted !== true || !shape?.svg || shape?.roads < 3 || shape?.reports < 1 || shape?.cities < 1) {
    console.error('渲染检查未通过：挂载、地图、城名与战报都必须有真实内容'); code = 1
  }

  // 标签遮挡回归：城名/地形名/河名/部队名两两重叠超过 12% 即失败。
  // 这几类标签各自有避让逻辑，改动布局时很容易只修好其中一对。
  const collisions = await ev(`(() => {
    const all = []
    for (const sel of ['.city-label', '.terrain-label', '.river-label', '.unit-label']) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect()
        all.push({ t: el.textContent.trim(), x1: r.left, y1: r.top, x2: r.right, y2: r.bottom })
      }
    }
    const hit = (a, b) => { const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1); const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1); return w > 0 && h > 0 ? w * h : 0 }
    const out = []
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]
      const area = Math.min((a.x2 - a.x1) * (a.y2 - a.y1), (b.x2 - b.x1) * (b.y2 - b.y1))
      if (hit(a, b) > area * 0.12) out.push(a.t + ' x ' + b.t)
    }
    return out
  })()`)
  console.log('label collisions:', Array.isArray(collisions) ? (collisions.length ? JSON.stringify(collisions) : 'none') : collisions)
  if (!Array.isArray(collisions)) { console.error('无法读取地图标签碰撞结果：' + collisions); code = 1 }
  else if (collisions.length) { console.error('地图标签重叠 ' + collisions.length + ' 处'); code = 1 }

  // 站外请求：离线可玩是发布硬要求，出现任何外部域名都算失败
  if (page.requests.length === 0) { console.error('没有采集到任何网络请求，离线检查无效'); code = 1 }
  const external = externalRequests(page.requests, new URL(URL_).origin)
  console.log('external requests:', external.length ? JSON.stringify(external.slice(0, 5)) : 'none')
  if (external.length) { console.error('出现站外请求'); code = 1 }

  if (page.errors.length) { console.error('页面错误 ' + page.errors.length + ' 条：'); for (const e of page.errors.slice(0, 10)) console.error(' - ' + e); code = 1 }
  else console.log('无控制台错误')
} finally {
  page.close()
}
process.exitCode = code
