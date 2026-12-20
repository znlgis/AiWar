// 自动通关：跑完整局并统计决策次数、结算评级，用来做发布前的人工兜底。
// 需要先起预览服务：pnpm build && pnpm preview:toy
import { launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.CDP ?? 9225)
const W = 1280
const H = 900

const page = await launchBrowser({ port: PORT, width: W, height: H })
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await setViewport({ width: W, height: H, mobile: false })
  await navigate(URL_)
  await sleep(2000)
  await clickText('开始战役')
  await sleep(500)
  await clickText('开始推演')
  await sleep(800)
  // 加速两次：×1 → ×2 → ×4
  await clickText('×1')
  await sleep(200)
  const label = await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('×'));return b?b.textContent.trim():'none'})()")
  console.log('speed label after one click', label)
  try { await clickText('×2') } catch { /* 已经是 ×4 时点不到 */ }
  await sleep(300)

  let decisions = 0
  let ended = false
  let failed = false
  for (let i = 0; i < 400; i++) {
    const state = await ev("(()=>({over:!!document.querySelector('.result-page'), modal:!!document.querySelector('.overlay .sheet')}))()")
    if (state?.over) { ended = true; break }
    if (state?.modal) {
      // 选推荐项（第一个）再确认
      const picked = await ev("(()=>{const opts=[...document.querySelectorAll('.option')];if(opts[0]){opts[0].click();return true}return false})()")
      await sleep(150)
      const confirmed = await clickText('确认此策')
      console.log('decision', decisions, 'picked', picked, 'confirmed', confirmed)
      if (picked !== true || confirmed !== true) {
        console.error('决策未被界面受理，停止自动通关')
        failed = true
        break
      }
      decisions++
      await sleep(400)
      // 确认后让推演继续跑
      await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='继续');if(b){b.click();return true}return false})()")
      continue
    }
    await sleep(250)
  }
  console.log('ended', ended, 'decisions', decisions)
  await shot('10-battle-mid')
  if (ended) {
    await sleep(400)
    await shot('11-result')
    // 评级渲染成 SVG 印章（GradeSeal），不是文本节点：读它的 aria-label
    const grade = await ev("(()=>{const g=document.querySelector('svg.grade-seal');if(!g)return 'none';const label=g.getAttribute('aria-label');const t=g.querySelector('text');return (label?label+' ':'')+(t?t.textContent.trim():'')})()")
    console.log('grade', grade)
    if (!grade || grade === 'none') { console.error('结算页没有评级印章'); failed = true }
  }
  if (!ended) { console.error('400 轮内没走到结算页'); process.exitCode = 1 }
  if (failed) process.exitCode = 1
} finally {
  page.close()
}
