// 单步推到结算页并抓图，同时把战报的 DOM 结构读回来做断言。
// 用「暂停 + 单步」驱动而不是计时器：结果稳定，不受机器快慢影响。
// 需要先起预览服务：pnpm build && pnpm preview:toy
//   PACK=0 node scripts/shoot-result.mjs     # PACK 是标题页战役卡片的序号
import { launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PACK = Number(process.env.PACK ?? -1)
const PORT = Number(process.env.CDP ?? 9251)
const W = Number(process.env.W ?? 1280)
const H = Number(process.env.H ?? 1000)

const page = await launchBrowser({ port: PORT, width: W, height: H })
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await setViewport({ width: W, height: H, mobile: false })
  await navigate(URL_)
  await sleep(1800)

  // 先在标题页选战役（选完再进入，否则开的是上一场）
  if (PACK >= 0) {
    const picked = await ev("(()=>{const b=[...document.querySelectorAll('button.campaign')];if(b[" + PACK + "]){b[" + PACK + "].click();return b[" + PACK + "].textContent.trim().slice(0,12)}return 'none'})()")
    console.log('pack', PACK, '->', picked)
    await sleep(350)
  }
  await clickText('开始战役'); await sleep(450)
  await clickText('开始推演'); await sleep(700)

  // 先暂停，再用「单步」逐日推进：这是最稳的驱动方式，不依赖计时器
  await clickText('暂停'); await sleep(200)

  let steps = 0
  let reached = false
  for (let i = 0; i < 400; i++) {
    const st = await ev("(()=>({over:!!document.querySelector('.result-page'),modal:!!document.querySelector('.overlay .sheet')}))()")
    if (st?.over) { reached = true; break }
    if (st?.modal) {
      await ev("(()=>{const o=[...document.querySelectorAll('.option')];if(o[0]){o[0].click();return true}return false})()")
      await sleep(90)
      await clickText('确认此策')
      await sleep(160)
      await clickText('暂停')
      await sleep(90)
      continue
    }
    const r = await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='单步');if(b&&!b.disabled){b.click();return 'ok'}return b?'disabled':'none'})()")
    steps++
    if (r !== 'ok') { await clickText('暂停'); await sleep(80) }
    await sleep(70)
  }
  console.log('reached', reached, 'steps', steps)
  if (!reached) { console.error('400 轮内没走到结算页'); process.exitCode = 1 }
  await shot(reached ? '60-result-top' : '60-no-result')
  if (reached) {
    const info = await ev("(()=>({verdict:(document.querySelector('.verdict')||{}).textContent,headline:(document.querySelector('.ending')||{}).textContent,chronicle:document.querySelectorAll('.chronicle li').length,metrics:document.querySelectorAll('.metric').length,reading:document.querySelectorAll('.reading').length,decisions:document.querySelectorAll('.decisions tbody tr').length,turn:(document.querySelector('.turn')||{}).textContent,hint:(document.querySelector('.loss p')||{}).textContent}))()")
    console.log('RESULT', JSON.stringify(info))
    await ev("(()=>{const el=document.querySelector('.result-page');if(el)el.scrollTop=560;return 1})()")
    await sleep(300)
    await shot('61-result-mid')
    await ev("(()=>{const el=document.querySelector('.result-page');if(el)el.scrollTop=1200;return 1})()")
    await sleep(300)
    await shot('62-result-lower')
    await ev("(()=>{const el=document.querySelector('.result-page');if(el)el.scrollTop=el.scrollHeight;return 1})()")
    await sleep(300)
    await shot('63-result-bottom')
  }
  console.log('LOGS', page.errors.slice(-8).join(' | '))
} finally {
  page.close()
}
