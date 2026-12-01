// 地图交互检查：缩放按钮、真实指针拖拽、音效开关。
// 需要先起预览服务：pnpm build && pnpm preview:toy
import { launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.CDP ?? 9227)

const page = await launchBrowser({ port: PORT, width: 1280, height: 900 })
let code = 0
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable')
  await send('Runtime.enable')
  await setViewport({ width: 1280, height: 900, mobile: false })
  await navigate(URL_)
  await sleep(2200)
  await clickText('开始战役'); await sleep(500)
  await clickText('开始推演'); await sleep(1000)

  // —— 缩放：点两次「+」，看地图分组的 transform 是否真的变了 ——
  const before = await ev("(()=>{const g=document.querySelector('.map-svg g');return g?g.getAttribute('transform'):'none'})()")
  const zoom = await ev('(()=>{const b=[...document.querySelectorAll(".map-tools button")].find(x=>x.textContent.indexOf("+")>=0);if(b){b.click();b.click();return true}return false})()')
  await sleep(400)
  const after = await ev("(()=>{const g=document.querySelector('.map-svg g');return g?g.getAttribute('transform'):'none'})()")
  await shot('20-map-zoom')
  console.log('zoom clicked', zoom, 'transform', before, '->', after)
  if (!zoom || before === after) { console.error('缩放没有改变地图 transform'); code = 1 }

  // —— 拖拽：用 CDP 真实派发指针事件（不是合成 DOM 事件），走完整的 pointerdown/move/up 路径 ——
  const box = await ev("(()=>{const r=document.querySelector('.map-svg').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()")
  if (!box || typeof box.x !== 'number') { console.error('拿不到地图容器的位置'); code = 1 }
  else {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    for (let i = 1; i <= 6; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + i * 20, y: box.y + i * 12, button: 'left', buttons: 1 })
      await sleep(30)
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x + 120, y: box.y + 72, button: 'left', clickCount: 1 })
    await sleep(300)
    const dragged = await ev("(()=>{const g=document.querySelector('.map-svg g');return g?g.getAttribute('transform'):'none'})()")
    console.log('drag transform', after, '->', dragged)
    await shot('21-map-drag')
    if (dragged === after) { console.error('拖拽没有改变地图 transform'); code = 1 }
  }

  // —— 音效开关：按钮文案要能翻面 ——
  const soundBefore = await ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.indexOf("音效")>=0);return b?b.textContent.trim():"none"})()')
  await clickText('音效')
  await sleep(200)
  const soundAfter = await ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.indexOf("音效")>=0);return b?b.textContent.trim():"none"})()')
  console.log('sound', soundBefore, '->', soundAfter)
  await shot('22-audio')
  if (soundBefore === soundAfter) { console.error('音效按钮文案没有变化'); code = 1 }
} finally {
  page.close()
}
process.exitCode = code
