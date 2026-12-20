// 浏览器冒烟/截图脚本的共用底座。
//
// 九个脚本原本各自复制了「找浏览器 → 起 Chrome → 连 CDP → send/ev/shot」这五十行，
// 于是同一类问题要修九遍：浏览器路径写死 C:/Program Files (x86)/Microsoft/Edge/...，
// 换台机器（或改用 Chrome、macOS、Linux）就整体失效；profile 目录还留在 .shots/profile-*，
// 每个几百 MB 且从不清理。这里收敛成一份，脚本只写自己的操作序列。
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 找到本机可用的 Chromium 内核浏览器；用 CHROME 环境变量可指定任意路径 */
export function findBrowser() {
  return CANDIDATES.find((path) => {
    try { return existsSync(path) } catch { return false }
  }) ?? null
}

export function requireBrowser() {
  const found = findBrowser()
  if (!found) {
    console.error('没有找到可用的 Chromium 浏览器（用 CHROME 环境变量指定可执行文件路径）')
    process.exit(2)
  }
  return found
}

/**
 * 起一个 headless 浏览器并连上 CDP。
 *
 * @param {object} [options]
 * @param {number} [options.port] 调试端口；并行跑多个脚本时各用各的，别撞车
 * @param {number} [options.width] 窗口宽
 * @param {number} [options.height] 窗口高
 * @param {number} [options.scaleFactor] 设备像素比
 * @param {boolean} [options.mobile] 是否按移动端视口
 * @param {boolean} [options.touch] 是否开启触摸模拟
 * @param {string} [options.shotDir] 截图目录，默认 .shots
 * @param {string} [options.browser] 指定浏览器可执行文件
 */
export async function launchBrowser(options = {}) {
  const {
    port = 9222,
    width = 1280,
    height = 900,
    scaleFactor = 1,
    mobile = false,
    touch = false,
    shotDir = '.shots',
    browser = requireBrowser(),
  } = options

  const outDir = resolve(shotDir)
  await mkdir(outDir, { recursive: true })
  // profile 放临时目录：留在仓库里会累积几百 MB，还容易被误提交
  const profile = await mkdtemp(join(tmpdir(), 'aiwar-cdp-'))
  const child = spawn(browser, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile, '--window-size=' + width + ',' + height,
    'about:blank',
  ], { stdio: 'ignore' })
  child.on('error', (error) => {
    console.error('浏览器启动失败：' + error.message)
    process.exit(2)
  })
  // 脚本中途抛错也要收掉浏览器，否则残留进程会一直占着调试端口
  process.once('exit', () => { try { child.kill() } catch { /* 已退出 */ } })

  async function target() {
    for (let i = 0; i < 100; i++) {
      try {
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
        // 首次启动的 Edge 可能先弹欢迎/同步等内部页；必须选真实测试页，
        // 否则输入都发到欢迎页，游戏循环看似卡死。优先选已导航到 http(s) 且非浏览器内部页。
        const pages = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        const page = pages.find((t) => /^https?:/.test(t.url || '')) ?? pages.find((t) => !/^(chrome|edge):/.test(t.url || '')) ?? pages[0]
        if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl
      } catch { /* 浏览器还没起来，继续等 */ }
      await sleep(200)
    }
    throw new Error('没拿到调试目标（端口 ' + port + '）')
  }

  const ws = new WebSocket(await target())
  let id = 0
  const pending = new Map()
  /** 页面异常与控制台 error：冒烟脚本据此判定失败 */
  const errors = []
  /** 全部网络请求 URL：断网检查据此找出站外请求 */
  const requests = []

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
      return
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push('exception: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 300))
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')
      errors.push('console.error: ' + text.slice(0, 300))
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      errors.push('log: ' + String(msg.params.entry.text ?? '').slice(0, 300))
    } else if (msg.method === 'Network.requestWillBeSent') {
      requests.push(msg.params.request.url)
    }
  })
  await new Promise((res, rej) => {
    ws.addEventListener('open', res)
    ws.addEventListener('error', rej)
  })

  function send(method, params = {}) {
    return new Promise((res, rej) => {
      const mid = ++id
      pending.set(mid, (msg) => (msg.error ? rej(new Error(method + ': ' + JSON.stringify(msg.error))) : res(msg.result)))
      ws.send(JSON.stringify({ id: mid, method, params }))
    })
  }

  // Network 域不启用时浏览器不会发送 Network.requestWillBeSent，requests 恒为空，
  // 所有「无站外请求」断言都会假绿。放在底座里，任何浏览器脚本都无法漏开。
  await send('Network.enable')

  /** 在页面里求值；表达式抛错时返回 'EXC:...' 而不是让脚本崩掉 */
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) return 'EXC:' + JSON.stringify(r.exceptionDetails).slice(0, 300)
    return r.result && r.result.value
  }

  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(resolve(outDir, name + '.png'), Buffer.from(r.data, 'base64'))
    console.log('shot', name)
  }

  /** 按可见文字点按钮（子串匹配，和手工点一样宽松） */
  function clickText(text) {
    const quoted = JSON.stringify(text)
    return ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim().indexOf(' + quoted + ')>=0);if(b){b.click();return true}return false})()')
  }

  async function setViewport(viewport = {}) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width ?? width,
      height: viewport.height ?? height,
      deviceScaleFactor: viewport.scaleFactor ?? scaleFactor,
      mobile: viewport.mobile ?? mobile,
    })
    if (viewport.touch ?? touch) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    }
  }

  function navigate(url) {
    return send('Page.navigate', { url })
  }

  function close() {
    try { ws.close() } catch { /* 已断开 */ }
    try { child.kill() } catch { /* 已退出 */ }
  }

  return { send, ev, shot, clickText, setViewport, navigate, close, errors, requests, child }
}

/** 站外请求：同源预览之外的一切 http(s) 请求都算违规 */
export function externalRequests(requests, allowedOrigin = 'http://127.0.0.1:4173') {
  const origin = new URL(allowedOrigin).origin
  return [...new Set(requests.filter((url) => {
    if (!/^https?:/.test(url)) return false
    try { return new URL(url).origin !== origin } catch { return true }
  }))]
}
