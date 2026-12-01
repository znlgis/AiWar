// 单场战役检查：从标题页选中指定战役，走到简报 / 战场 / 决策三个界面各截一张图。
// 需要先起预览服务：pnpm build && pnpm preview:toy
//   PACK_NAME=长平之战 node scripts/check-campaign.mjs
import { launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.CDP ?? 9229)
const PACK_NAME = process.env.PACK_NAME ?? '四渡赤水'
const SLUG = process.env.SLUG ?? 'pack'

const page = await launchBrowser({ port: PORT, width: 1280, height: 900 })
let code = 0
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await setViewport({ width: 1280, height: 900, mobile: false })
  await navigate(URL_)
  await sleep(2200)
  console.log('pick', PACK_NAME + ':', await clickText(PACK_NAME))
  await sleep(300)
  await clickText('开始战役'); await sleep(500)
  await shot('30-' + SLUG + '-briefing')
  await clickText('开始推演'); await sleep(1500)
  await shot('31-' + SLUG + '-battle')
  await sleep(2500)
  const modal = await ev("(()=>{const m=document.querySelector('.overlay .sheet');return m?m.querySelector('h2')?.textContent:'none'})()")
  console.log('modal:', modal)
  await shot('32-' + SLUG + '-decision')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(500)
  await shot('33-' + SLUG + '-mobile')
  if (page.errors.length) { console.error('页面错误 ' + page.errors.length + ' 条'); for (const e of page.errors.slice(0, 5)) console.error(' - ' + e); code = 1 }
} finally {
  page.close()
}
process.exitCode = code
