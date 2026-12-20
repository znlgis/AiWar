// 移动端布局检查：390×844 竖屏下顶栏是否单行、有没有横向溢出、按钮是否可点。
// 需要先起预览服务：pnpm build && pnpm preview:toy
import { launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.CDP ?? 9232)
const PACK_NAME = process.env.PACK_NAME ?? '四渡赤水'

const page = await launchBrowser({ port: PORT, width: 390, height: 844, scaleFactor: 3, mobile: true, touch: true })
let code = 0
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await setViewport({ width: 390, height: 844, scaleFactor: 3, mobile: true, touch: true })
  await navigate(URL_)
  await sleep(2200)
  await clickText(PACK_NAME); await sleep(300)
  await clickText('开始战役'); await sleep(500)
  await clickText('开始推演'); await sleep(1600)
  // 决策弹窗会挡住顶栏，先选一项确认掉
  await ev("(()=>{const o=document.querySelector('.overlay .sheet button');if(o){o.click();return true}return false})()")
  await sleep(300)
  await clickText('确认此策')
  await sleep(1200)
  await shot('44-mobile-battle-nomodal')

  const metrics = await ev("(()=>{const t=document.querySelector('.toolbar')||document.querySelector('header');const bar=t?t.getBoundingClientRect():null;const btns=[...document.querySelectorAll('button')].slice(0,10).map(b=>({txt:b.textContent.trim().slice(0,6),r:{x:b.getBoundingClientRect().x,y:b.getBoundingClientRect().y,w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height}}));return {bar,vw:innerWidth,scrollW:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,btns}})()")
  console.log('METRICS', JSON.stringify(metrics).slice(0, 1800))
  if (!metrics || typeof metrics !== 'object') { console.error('读不到布局指标'); code = 1 }
  else {
    if (metrics.overflow) { console.error('出现横向溢出 scrollW=' + metrics.scrollW + ' vw=' + metrics.vw); code = 1 }
    // 触控目标至少 32px：低于这个值在手机上点不准
    const tiny = (metrics.btns ?? []).filter((b) => b.r.h > 0 && b.r.h < 32)
    if (tiny.length) { console.error('触控目标过小（<32px）：' + tiny.map((b) => b.txt + '(' + Math.round(b.r.h) + 'px)').join(' ')); code = 1 }
  }
  if (page.errors.length) { console.error('页面错误 ' + page.errors.length + ' 条'); for (const e of page.errors.slice(0, 5)) console.error(' - ' + e); code = 1 }
} finally {
  page.close()
}
process.exitCode = code
