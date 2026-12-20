// 端到端验收：定策证据面板、结算后只读回放、回放码粘贴导入、存档不被改动。
// 需先 pnpm build && pnpm preview:toy；与现有冒烟共用 scripts/lib/cdp.mjs。
import { externalRequests, launchBrowser, sleep } from './lib/cdp.mjs'

const URL_ = process.argv[2] ?? 'http://127.0.0.1:4173/toy/aiwar-guiling/index.html'
const PORT = Number(process.env.PORT ?? 9257)
const page = await launchBrowser({ port: PORT, width: 1280, height: 900 })
let failed = 0
const check = (ok, label, detail = '') => {
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''))
  if (!ok) failed++
}
try {
  const { send, ev, shot, clickText, setViewport, navigate } = page
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable')
  await setViewport({ width: 1280, height: 900, mobile: false })
  await navigate(URL_); await sleep(1800)
  await clickText('开始战役'); await sleep(400)
  await clickText('开始推演'); await sleep(600)
  await clickText('暂停'); await sleep(150)
  let evidenceOk = false, evidenceText = '', decisions = 0, reached = false
  for (let i = 0; i < 420; i++) {
    const st = await ev("(()=>({result:!!document.querySelector('.result-page'),dialog:!!document.querySelector('.overlay .sheet'),ev:!!document.querySelector('.sheet .evidence')}))()")
    if (st?.result) { reached = true; break }
    if (st?.dialog) {
      if (!evidenceOk) {
      await ev("(()=>{const t=document.querySelector('.sheet .evidence-toggle');if(t&&t.getAttribute('aria-expanded')==='false')t.click();return true})()"); await sleep(80)
        evidenceText = await ev("(()=>document.querySelector('.sheet .evidence')?.innerText||'')()")
        evidenceOk = !!(st.ev && evidenceText.includes('此刻所知') && evidenceText.includes('送达') && !evidenceText.includes('尚未送达'))
      }
      // 先展开一个选项再点确认，确认证据区不会干扰正常定策
      await ev("(()=>{const o=document.querySelector('.overlay .sheet .option');if(o)o.click()})()"); await sleep(70)
      const ok = await clickText('确认此策'); if (!ok) { console.error('确认按钮未找到'); failed++; break }
      decisions++
      await sleep(120); await clickText('暂停'); await sleep(70); continue
    }
    const stepped = await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='单步');if(b&&!b.disabled){b.click();return true}return false})()")
    if (!stepped) { await clickText('暂停'); await sleep(60) }
    await sleep(45)
  }
  check(reached, '正常对局可走完', '决策 ' + decisions + ' 次')
  check(evidenceOk, '决策弹窗含定策前证据面板且不显示未送达军报', evidenceText.replace(/\s+/g, ' ').slice(0, 120))
  if (!reached) throw new Error('未到达结算页，后续回放检查无法继续')
  const saveBefore = await ev("localStorage.getItem('aiwar.save.v2.guiling-353bc')||''")
  check(!!saveBefore, '已存在进行中存档可用来验证不被回放改动', '字节 ' + saveBefore.length)
  await sleep(300)
  check(await clickText('回看本局'), '结算页可进入“回看本局”'); await sleep(500)
  const replayTop = await ev("(()=>({replay:!!document.querySelector('.replay-page'),title:document.querySelector('.replay-page h1')?.textContent||'',frame:document.querySelector('.replay-page .timeline .muted')?.textContent||'',tabs:[...document.querySelectorAll('.replay-page .tabs button')].map(b=>b.textContent.trim()),svg:!!document.querySelector('.replay-page .map-svg'),overflow:document.documentElement.scrollWidth>window.innerWidth,reportCount:document.querySelectorAll('.replay-page .report').length}))()")
  check(!!replayTop.replay && replayTop.title.includes('围魏救赵'), '回放视图打开且战役标题正确', JSON.stringify(replayTop))
  check(replayTop.tabs.join('/') === '当时已知/战后解密' && replayTop.svg && !replayTop.overflow, '默认玩家视角、地图渲染且桌面无横向溢出')
  const frameBefore = replayTop.frame
  await clickText('三步'); // 不应命中的按钮：只验证不误触
  check(await clickText('下一步'), '可逐步推进回放'); await sleep(200)
  const afterStep = await ev("(()=>document.querySelector('.replay-page .timeline .muted')?.textContent||'')()")
  check(afterStep !== frameBefore && afterStep.includes('当前第2日') && afterStep.includes('帧 2 /'), '下一步后日期与帧前进', frameBefore + ' → ' + afterStep)
  check(await clickText('播放'), '可播放回放'); await sleep(1600)
  const afterPlay = await ev("(()=>[...document.querySelectorAll('.replay-page .controls button')].find(b=>b.textContent.trim()==='暂停')?.textContent||document.querySelector('.replay-page .timeline .muted')?.textContent||'')()")
  check(afterPlay.includes('暂停'), '播放态提供暂停控件')
  await clickText('暂停'); await sleep(100)
  check(await clickText('下个定策'), '可跳到下一个关键定策'); await sleep(200)
  const afterJump = await ev("(()=>({action:document.querySelector('.replay-page .right b')?.textContent||'',frame:document.querySelector('.replay-page .muted')?.textContent||''}))()")
  check(afterJump.action.includes('定策') || afterJump.action.includes('逾时'), '跳转落在关键定策帧', JSON.stringify(afterJump))
  const knownText = await ev("document.querySelector('.replay-page .feed')?.innerText||''")
  check(!knownText.includes('尚未送达') && !knownText.includes('真实战场态势'), '默认“当时已知”不含事后真值或未送达军报', knownText.replace(/\s+/g, ' ').slice(0, 80))
  check(await clickText('战后解密'), '可显式切换战后解密'); await sleep(200)
  const truthText = await ev("document.querySelector('.replay-page .feed')?.innerText||''")
  check(truthText.includes('真实战场态势') && truthText.includes('兵力') && truthText.includes('全部军报记录'), '战后解密单独展示真值并标注', truthText.replace(/\s+/g, ' ').slice(0, 100))
  await shot('replay-truth')
  // 复制按钮：无头环境用桩捕获写出的文本，用于后续粘贴导入回归
  await ev("(()=>{window.__copied='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(t)=>{window.__copied=String(t)},readText:async()=>window.__copied}});return true})()")
  await clickText('复制回放码'); await sleep(250)
  const code = await ev('window.__copied')
  let parsed = null
  try { parsed = JSON.parse(code) } catch { /* 记为失败 */ }
  check(!!parsed && parsed.kind === 'aiwar-replay' && parsed.packId === 'guiling-353bc' && Array.isArray(parsed.actions) && parsed.actions.length > 5, '可复制结构化回放码', '动作数 ' + (parsed?.actions?.length ?? 0) + '，字节 ' + String(code).length)
  check(!!parsed && !('state' in parsed) && !('evidenceLog' in parsed) && !('replayLog' in parsed), '回放码只含动作，不含状态真值/证据/日志副本')
  const afterReplaySave = await ev("localStorage.getItem('aiwar.save.v2.guiling-353bc')||''")
  check(afterReplaySave === saveBefore, '回放全程不改动进行中的存档')
  check(await clickText('退出回放'), '退出回放'); await sleep(300)
  check(await ev("!!document.querySelector('.result-page')"), '退出后回到结算页')
  check(await clickText('返回标题'), '返回标题页'); await sleep(300)
  check(await clickText('载入回放码'), '标题页有回放码入口'); await sleep(250)
  check(await ev("!!document.querySelector('.dialog .paste-zone')"), '打开载入回放码对话框')
  // 合成粘贴事件：模拟用户点击“在此粘贴”后 Ctrl+V（不走文件上传/LocalStorage 注入）
  await ev("(()=>{const z=document.querySelector('.dialog .paste-zone');z.focus();const dt=new DataTransfer();dt.setData('text/plain',window.__copied);z.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));return true})()"); await sleep(150)
  const pasteState = await ev("(()=>({read:document.querySelector('.dialog')?.innerText||'',btnDisabled:document.querySelector('.dialog footer .btn.primary')?.disabled}))()")
  check(pasteState.read.includes('已读取回放码') && pasteState.btnDisabled === false, '粘贴回放码后启用重演按钮', pasteState.read.replace(/\s+/g, ' ').slice(0, 120))
  check(await clickText('重演此局'), '发起只读重演'); await sleep(500)
  const imported = await ev("(()=>({onReplay:!!document.querySelector('.replay-page'),dialog:!!document.querySelector('.dialog'),title:document.querySelector('.replay-page h1')?.textContent||'',frames:document.querySelector('.replay-page .timeline .muted')?.textContent||''}))()")
  check(imported.onReplay && !imported.dialog && imported.title.includes('围魏救赵'), '粘贴导入回放码成功进入只读回放', JSON.stringify(imported))
  check(imported.frames.includes('帧 1 / ' + (parsed.actions.length + 1)), '导入回放帧数等于操作数+开局', imported.frames)
  // 坏回放码：错误应清楚可见，不进入回放
  await clickText('退出回放'); await sleep(250)
  await clickText('载入回放码'); await sleep(200)
  await ev("(()=>{const z=document.querySelector('.dialog .paste-zone');const dt=new DataTransfer();dt.setData('text/plain','{not-json');z.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));return true})()"); await sleep(100)
  await clickText('重演此局'); await sleep(150)
  const err = await ev("document.querySelector('.dialog .error')?.textContent||''")
  check(err.includes('JSON'), '无效回放码给出可读错误且不崩溃', err)
  await clickText('取消'); await sleep(100)
  const saveAfterImport = await ev("localStorage.getItem('aiwar.save.v2.guiling-353bc')||''")
  check(saveAfterImport === saveBefore, '导入回放与失败路径都不改存档')

  // 手机竖屏：导入码回放后检查无横向溢出、关键按钮可见
  await setViewport({ width: 390, height: 844, scaleFactor: 2, mobile: true, touch: true }); await sleep(300)
  await clickText('载入回放码'); await sleep(200)
  await ev("(()=>{const z=document.querySelector('.dialog .paste-zone');const dt=new DataTransfer();dt.setData('text/plain',window.__copied);z.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));return true})()"); await sleep(120)
  await clickText('重演此局'); await sleep(450)
  const mobile = await ev("(()=>({overflowX:document.documentElement.scrollWidth>window.innerWidth,svg:!!document.querySelector('.replay-page .map-svg'),buttons:[...document.querySelectorAll('.replay-page button')].filter(b=>b.offsetParent!==null).map(b=>({t:b.textContent.trim().slice(0,12),h:b.getBoundingClientRect().height,w:b.getBoundingClientRect().width})).filter(b=>b.h<32||b.w<32)}))()")
  check(mobile.svg && !mobile.overflowX, '390×844 回放视图有地图且无横向溢出', JSON.stringify(mobile))
  check(mobile.buttons.length === 0, '手机回放可见按钮触控尺寸不小于 32px', JSON.stringify(mobile.buttons.slice(0, 5)))
  await shot('replay-mobile')

  // 旧存档兼容：把一份真实进行中的存档去掉新字段再写回，刷新后可继续且不会白屏
  await navigate(URL_); await sleep(1000)
  await clickText('开始战役'); await sleep(350); await clickText('开始推演'); await sleep(500)
  await clickText('暂停'); await sleep(120)
  for (let i = 0; i < 4; i++) {
    await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='单步');if(b)b.click();return 1})()"); await sleep(350)
    if (await ev("!!document.querySelector('.sheet .option')")) {
      await ev("(()=>{const o=document.querySelector('.sheet .option');if(o)o.click()})()"); await sleep(80); await clickText('确认此策'); await sleep(150); await clickText('暂停'); await sleep(100)
    }
  }
  const midSave = await ev("localStorage.getItem('aiwar.save.v2.guiling-353bc')||''")
  let midOk = false
  try { const s = JSON.parse(midSave); midOk = !s.state.over && !s.state.endingId && s.state.tick > 0 && Array.isArray(s.state.replayLog) && s.state.replayLog.length > 0 } catch { /* 记为失败 */ }
  check(midOk, '新开战局能保存进行中的回放日志', midSave.length + ' 字节')
  await ev("(()=>{const k='aiwar.save.v2.guiling-353bc';const d=JSON.parse(localStorage.getItem(k));delete d.state.replayLog;delete d.state.evidenceLog;localStorage.setItem(k,JSON.stringify(d));return true})()")
  await navigate(URL_); await sleep(1000)
  check(await clickText('继续本战役'), '继续本战役读取缺少新字段的旧存档'); await sleep(200)
  const oldLoaded = await ev("(()=>({battle:!!document.querySelector('.battle'),result:!!document.querySelector('.result-page'),modal:!!document.querySelector('.sheet'),date:document.querySelector('.battle .date')?.textContent||''}))()")
  await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='暂停');if(b)b.click();return true})()")
  check(oldLoaded.battle && !oldLoaded.result && !!oldLoaded.date, '缺新字段的旧存档可正常读取进入战局', JSON.stringify(oldLoaded))
  const ext = externalRequests(page.requests, new URL(URL_).origin)
  check(ext.length === 0, '全流程无站外请求', ext.slice(0, 3).join(', '))
  check(page.errors.length === 0, '全流程无控制台错误', page.errors.slice(0, 4).join(' | '))
} catch (e) {
  console.error('检查脚本异常：', e?.stack || e); failed++
} finally {
  page.close()
}
console.log(failed ? 'FAILED ' + failed + ' 项' : 'ALL REPLAY CHECKS PASSED')
process.exitCode = failed ? 1 : 0
