// 存档、决策计时、模态焦点与新交互的浏览器回归。需先 pnpm build && pnpm preview:toy。
import { externalRequests, launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = process.argv[2] ?? 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.PORT ?? 9258)
const KEY = 'aiwar.save.v2.guiling-353bc'
const page = await launchBrowser({ port: PORT, width: 1280, height: 900 })
let failed = 0
const check = (ok, label, detail = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : '')); if (!ok) failed++ }
const { send, ev, navigate, clickText } = page
const button = (text) => `([...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}))`
async function key(key, code, vk, modifiers = 0) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers })
}
async function openApp(clear = true) {
  if (clear) { await ev('localStorage.clear()'); await navigate(URL_); await sleep(650) }
  await navigate(URL_); await sleep(650)
}
try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable')
  await openApp()
  check(await ev('!!document.querySelector(".title-page")'), '标题页打开')

  // 1) 回放导入对话框：打开即聚焦，Tab 不穿出，Esc 后回到触发按钮。
  const opened = await ev(`(()=>{const b=${button('载入回放码')};b.focus();b.click();return true})()`)
  await sleep(250)
  check(opened && await ev('document.activeElement?.closest(".dialog") === document.querySelector(".dialog") && document.querySelector(".dialog") !== null'), '回放导入打开后焦点进入对话框')
  for (let i = 0; i < 6; i++) await key('Tab', 'Tab', 9)
  check(await ev('!!document.activeElement?.closest(".dialog")'), 'Tab 六次后焦点仍在对话框内')
  await key('Tab', 'Tab', 9, 8)
  check(await ev('!!document.activeElement?.closest(".dialog")'), 'Shift+Tab 焦点不穿出对话框')
  await key('Escape', 'Escape', 27); await sleep(200)
  check(await ev(`!document.querySelector('.dialog') && document.activeElement === ${button('载入回放码')}`), 'Esc 关闭对话框并把焦点还给触发按钮')

  // 2) 损坏存档：原样保留、明确报错，不静默开新局覆盖。
  await ev(`localStorage.setItem(${JSON.stringify(KEY)}, '{"v":1,"state":{"tick":2}}')`)
  await navigate(URL_); await sleep(650)
  check(await ev('document.querySelector(".title-page")?.innerText.includes("存档异常") === true'), '损坏存档在标题页标记为异常')
  await clickText('继续本战役'); await sleep(200)
  const bad = await ev(`({title:!!document.querySelector('.title-page'),error:document.querySelector('.save-error')?.textContent||'',raw:localStorage.getItem(${JSON.stringify(KEY)})})`)
  check(bad.title && bad.error.includes('原存档未被改动') && bad.raw === '{"v":1,"state":{"tick":2}}', '损坏存档不被覆盖且显示可读错误', JSON.stringify(bad))
  await ev('localStorage.clear()'); await navigate(URL_); await sleep(500)

  // 3) 弃局：清档，且回看/导出保留弃局元数据。
  await clickText('开始战役'); await sleep(250); await clickText('开始推演'); await sleep(80); await clickText('暂停'); await sleep(100)
  await clickText('单步'); await sleep(150)
  await ev('window.confirm = () => true')
  await clickText('放弃'); await sleep(250)
  check(await ev('!!document.querySelector(".result-page") && document.querySelector(".verdict")?.textContent.includes("弃局")'), '主动弃局进入结算')
  check(await ev(`localStorage.getItem(${JSON.stringify(KEY)}) === null`), '弃局后本地存档已清除')
  await ev('window.__copied = ""; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__copied = String(t) } } })')
  await clickText('回看本局'); await sleep(350)
  check(await ev('!!document.querySelector(".replay-page") && document.querySelector(".replay-page .muted")?.textContent.includes("弃局回放")'), '本地弃局回看保留弃局标记')
  await clickText('复制回放码'); await sleep(150)
  const abandonedCode = await ev('window.__copied')
  let parsedAbandoned = null; try { parsedAbandoned = JSON.parse(abandonedCode) } catch { /* checked below */ }
  check(parsedAbandoned?.abandoned === true, '弃局回放码带有 abandoned 元数据')
  await navigate(URL_); await sleep(500)
  check(await ev(`localStorage.getItem(${JSON.stringify(KEY)}) === null`), '隐藏与刷新不会把已弃局存档写回')

  // 4) 待决倒计时：不因刷新重置；过期后自动逾时且仅一次。
  await openApp()
  await clickText('开始战役'); await sleep(250); await clickText('开始推演'); await sleep(80); await clickText('暂停'); await sleep(100)
  for (let i = 0; i < 20; i++) {
    if (await ev('!!document.querySelector(".overlay .sheet .option")')) break
    await ev(`(()=>{const b=${button('单步')}; if (b && !b.disabled) { b.click(); return true } return false})()`)
    await sleep(160)
  }
  const savedPending = await ev(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) || 'null')`)
  check(!!savedPending?.state?.pendingNode && Number.isFinite(savedPending?.deadlineAt), '待决节点立即落盘并保存绝对截止时刻')
  const before = await ev('document.querySelector(".count")?.textContent || ""')
  await sleep(1500)
  const after = await ev('document.querySelector(".count")?.textContent || ""')
  check(before !== after && before.includes('还剩') && after.includes('还剩'), '决策倒计时可见且会走', before + ' -> ' + after)
  await navigate(URL_); await sleep(600); await clickText('继续本战役'); await sleep(350)
  const resumed1 = await ev('document.querySelector(".count")?.textContent || ""')
  await sleep(1500)
  const resumed2 = await ev('document.querySelector(".count")?.textContent || ""')
  check(!!resumed1 && resumed1 !== resumed2 && !resumed1.includes('还剩 0 秒'), '刷新续玩后沿用剩余窗口继续倒计时', resumed1 + ' -> ' + resumed2)
  // 先离开战斗页（停止内存计时器），再在标题页把存档截止时刻改成过去，避免被旧计时器写回。
  await navigate(URL_); await sleep(600)
  await ev(`(()=>{const d=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}));d.deadlineAt=Date.now()-1000;localStorage.setItem(${JSON.stringify(KEY)},JSON.stringify(d));return true})()`)
  await clickText('继续本战役'); await sleep(500)
  await navigate(URL_); await sleep(600); await clickText('继续本战役'); await sleep(500)
  const expired = await ev(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) || 'null')`)
  const timeouts = expired?.state?.choiceLog?.filter(c => c.nodeId === 'n1' && c.timeout) ?? []
  check(timeouts.length === 1, '过期存档恢复后立即且只逾时结算一次', 'timeouts=' + timeouts.length)
  await sleep(900)
  const expiredAgain = await ev(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) || 'null')`)
  check((expiredAgain?.state?.choiceLog?.filter(c => c.nodeId === 'n1' && c.timeout).length ?? 0) === 1, '逾时后不会重复结算')

  // 5) 打开军令面板直到主决断触发：只留决策弹窗，焦点不被下层遮住。
  await openApp()
  await clickText('开始战役'); await sleep(250); await clickText('开始推演'); await sleep(250)
  await clickText('军令'); await sleep(200)
  check(await ev('!!document.querySelector("[aria-labelledby=order-title]")'), '军令面板可打开')
  let modal = false
  for (let i = 0; i < 50; i++) {
    await sleep(200)
    modal = await ev('!!document.querySelector(".sheet .option")')
    if (modal) break
  }
  const modalState = await ev(`({dialogs:document.querySelectorAll('[role=dialog]').length, decision:!!document.querySelector('.sheet .evidence'), order:!!document.querySelector('[aria-labelledby=order-title]'), focusInDecision:!!document.activeElement?.closest('.sheet')?.querySelector('.option'), choices:document.querySelectorAll('.sheet .option').length})`)
  check(modal && modalState.dialogs === 1 && modalState.decision && !modalState.order && modalState.focusInDecision && modalState.choices >= 3, '主决断触发时军令面板关闭，仅保留一个活动对话框且焦点正确', JSON.stringify(modalState))
  await ev('(()=>{const o=document.querySelector(".sheet .option");if(o)o.click();return true})()'); await sleep(100)
  await clickText('确认此策'); await sleep(250)
  check(await ev('!document.querySelector("[role=dialog]")'), '确认定策后遮罩正常解除')
  await clickText('暂停'); await sleep(100)

  const ext = externalRequests(page.requests, new URL(URL_).origin)
  check(ext.length === 0 && page.requests.length > 0, '全流程无站外请求且网络事件已实际采集', `${page.requests.length} requests, ext=${ext.length}`)
  check(page.errors.length === 0, '全流程无控制台错误', page.errors.slice(0, 4).join(' | '))
} catch (error) {
  console.error('检查脚本异常：', error?.stack || error); failed++
} finally {
  page.close()
}
console.log(failed ? 'FAILED ' + failed + ' 项' : 'ALL SESSION CHECKS PASSED')
process.exitCode = failed ? 1 : 0
