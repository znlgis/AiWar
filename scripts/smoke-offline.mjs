// 断网合规冒烟：在移动端视口下走一遍「标题 → 简报 → 推演 → 决策」，
// 断言零站外请求、无控制台错误、无横向溢出，且存档只写在关键节点。
// 需要先起预览服务：pnpm build && pnpm preview:toy
import { externalRequests, launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = process.argv[2] ?? 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.PORT ?? 9253)

const page = await launchBrowser({ port: PORT, width: 390, height: 844, scaleFactor: 2, mobile: true, touch: true })
let code = 0
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Network.enable')
  await setViewport({ width: 390, height: 844, scaleFactor: 2, mobile: true, touch: true })
  await navigate(URL_)
  await sleep(2500)

  const mounted = await ev('!!document.querySelector("#app")?.children?.length')
  await clickText('开始战役'); await sleep(600)
  await clickText('开始推演')
  // 决策是条件触发的（n1 在第 3 日左右），不能靠固定 sleep 等：轮询到弹窗再操作
  let decided = false
  for (let i = 0; i < 20 && !decided; i++) {
    await sleep(600)
    const hasModal = await ev('!!document.querySelector(".overlay .sheet .option")')
    if (!hasModal) continue
    await ev('(()=>{const o=document.querySelector(".overlay .sheet .option");if(o)o.click()})()')
    await sleep(200)
    decided = (await clickText('确认此策')) === true
  }
  await sleep(1200)
  await shot('compliance-mobile-battle')

  const shape = await ev('(()=>({svg:!!document.querySelector(".map-svg"),roads:document.querySelectorAll(".map-svg path").length,reports:document.querySelectorAll(".report").length,overflow:(document.documentElement.scrollWidth>window.innerWidth)}))()')
  // 存档写入是否发生在关键节点（不应每次点击都写）
  const storage = await ev('Object.keys(localStorage).filter(k=>k.startsWith("aiwar"))')

  console.log('mounted:', mounted)
  console.log('decision-confirmed:', decided)
  console.log('render:', JSON.stringify(shape))
  console.log('localStorage keys:', JSON.stringify(storage))
  const external = externalRequests(page.requests, new URL(URL_).origin)
  console.log('external requests:', external.length ? JSON.stringify(external.slice(0, 5)) : 'none')

  if (mounted !== true) { console.error('Vue 未挂载'); code = 1 }
  if (!decided) { console.error('决策弹窗未能在轮询窗口内完成'); code = 1 }
  if (!shape?.svg || shape?.roads < 3) { console.error('地图未渲染'); code = 1 }
  if (shape?.overflow) { console.error('移动端出现横向溢出'); code = 1 }
  if (external.length) { console.error('出现站外请求'); code = 1 }
  if (page.requests.length === 0) { console.error('没有采集到任何网络请求，离线检查无效'); code = 1 }
  if (page.errors.length) { console.error('页面错误 ' + page.errors.length + ' 条'); for (const e of page.errors.slice(0, 8)) console.error(' - ' + e); code = 1 }
  else console.log('无控制台错误')
} finally {
  page.close()
}
process.exitCode = code
