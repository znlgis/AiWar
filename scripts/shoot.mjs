// 截四张标准图（标题 / 简报 / 战场 / 决策），用来快速看改版后的第一眼。
// 需要先起预览服务：pnpm build && pnpm preview:toy
import { launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = process.argv[2] ?? 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const W = Number(process.env.W ?? 1280)
const H = Number(process.env.H ?? 900)
const PORT = Number(process.env.CDP ?? 9223)

const page = await launchBrowser({ port: PORT, width: W, height: H, mobile: W < 700 })
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await setViewport({ width: W, height: H, mobile: W < 700 })
  await navigate(URL_)
  await sleep(2200)
  await shot('01-title')
  console.log('title click', await clickText('开始战役'))
  await sleep(600)
  await shot('02-briefing')
  console.log('brief click', await clickText('开始推演'))
  await sleep(900)
  await shot('03-battle')
  await sleep(2600)
  await shot('04-decision')
  console.log('decision present', await ev("!!document.querySelector('.overlay .sheet')"))
  console.log('errors', await ev("window.__errs ? window.__errs.length : 'n/a'"))
} finally {
  page.close()
}
