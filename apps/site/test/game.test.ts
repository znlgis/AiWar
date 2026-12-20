import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'aiwar.save.v2.guiling-353bc'
const CHIBI_KEY = 'aiwar.save.v2.chibi-208'
let saved = new Map<string, string>()
let listeners: Record<string, ((evt?: unknown) => void)[]> = {}
let game: typeof import('../src/store/game')

async function freshGame() {
  vi.resetModules()
  game = await import('../src/store/game')
  game.initStore()
  return game
}
function pendingSave() { return JSON.parse(saved.get(KEY)!) }
function hidePage() { for (const fn of listeners.visibilitychange ?? []) fn() }
function saveRaw() { return saved.get(KEY) ?? null }
function clickContinueHard() {
  // 新开一局后把难度调到普通，驱动到第一个待决节点
  game.store.difficulty = 'normal'
  game.startGame(false, 'guiling-353bc')
  for (let i = 0; i < 20 && !game.store.ui?.pendingNode; i++) game.step()
  expect(game.store.ui?.pendingNode).toBeTruthy()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
  saved = new Map()
  listeners = {}
  const storage = {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => { saved.set(k, String(v)) },
    removeItem: (k: string) => { saved.delete(k) },
    clear: () => saved.clear(),
  }
  const win = {
    setInterval: (fn: () => void, ms: number) => globalThis.setInterval(fn, ms),
    clearInterval: (id: number) => globalThis.clearInterval(id),
    confirm: vi.fn(() => true),
    addEventListener: (type: string, cb: (evt?: unknown) => void) => { (listeners[type] ??= []).push(cb) },
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('document', {
    visibilityState: 'hidden',
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
  })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('对局存档与决策计时', () => {
  it('待决节点立即落盘，刷新后沿用同一截止时刻并自动逾时一次', async () => {
    await freshGame()
    clickContinueHard()
    const node = game.store.ui!.pendingNode!
    const seconds = game.currentPack().difficulty.normal.decisionSeconds
    const payload = pendingSave()
    const initialChoices = payload.state.choiceLog.length
    expect(payload.state.pendingNode).toBe(node)
    expect(payload.deadlineAt).toBe(Date.now() + seconds * 1000)
    await vi.advanceTimersByTimeAsync(4100)
    expect(game.store.ui!.decisionSeconds).toBe(seconds - 4)

    // 模拟刷新：内存状态重建，但 localStorage 与系统时钟继续向前。
    game.backToTitle()
    game.startGame(true, 'guiling-353bc')
    expect(game.store.view).toBe('battle')
    expect(game.store.ui!.pendingNode).toBe(node)
    expect(game.store.ui!.decisionSeconds).toBeLessThanOrEqual(seconds - 4)
    expect(game.store.ui!.decisionSeconds).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(3000)
    expect(game.store.ui!.decisionSeconds).toBeLessThanOrEqual(seconds - 7)
    expect(game.store.ui!.pendingNode).toBe(node)

    await vi.advanceTimersByTimeAsync(Math.max(0, payload.deadlineAt - Date.now()) + 100)
    expect(game.store.ui!.pendingNode).toBeNull()
    expect(initialChoices).toBe(0)
    expect(pendingSave().state.choiceLog).toHaveLength(initialChoices + 1)
    expect(pendingSave().state.choiceLog.at(-1)).toMatchObject({ nodeId: node, timeout: true })
    await vi.advanceTimersByTimeAsync(3000)
    expect(pendingSave().state.choiceLog).toHaveLength(initialChoices + 1)
    game.stop()
  })

  it('已过截止时刻的存档恢复后立即结算，而不是重置窗口', async () => {
    await freshGame()
    clickContinueHard()
    game.backToTitle()
    const payload = pendingSave()
    payload.deadlineAt = Date.now() - 5000
    saved.set(KEY, JSON.stringify(payload))
    game.startGame(true, 'guiling-353bc')
    expect(game.store.ui!.pendingNode).toBeNull()
    expect(pendingSave().state.choiceLog.at(-1)).toMatchObject({ timeout: true })
    game.stop()
  })

  it('任意一日终局都会保存最终状态，重载回到结算页', async () => {
    await freshGame()
    vi.spyOn(Math, 'random').mockReturnValue(0.20261220)
    game.store.difficulty = 'normal'
    game.startGame(false, 'guiling-353bc')
    for (let i = 0; i < 500 && game.store.view !== 'result'; i++) {
      if (game.store.ui?.pendingNode) game.choose(game.store.ui.options.at(-1)!.id)
      else game.step()
    }
    expect(game.store.view).toBe('result')
    const payload = pendingSave()
    expect(payload.state.over).toBe(true)
    expect(payload.state.tick).toBe(game.store.ui!.tick)
    expect(payload.state.endingId).toBe(game.store.ui!.score!.endingId)
    game.backToTitle()
    game.startGame(true, 'guiling-353bc')
    expect(game.store.view).toBe('result')
    expect(game.store.ui!.tick).toBe(payload.state.tick)
  })
})
describe('归属隔离、弃局回放与旧档保护', () => {
  it('切到另一战役时隐藏页面仍只写原对局所属战役的存档', async () => {
    await freshGame()
    clickContinueHard()
    game.backToTitle()
    const original = saved.get(KEY)!
    game.store.packId = 'chibi-208'
    game.store.difficulty = 'hell'
    hidePage()
    expect(saved.get(KEY)).toBe(original)
    expect(saved.has(CHIBI_KEY)).toBe(false)
  })

  it('弃局后清档且隐藏页面不会写回；回看与导入都保留弃局标记，退出恢复原选择', async () => {
    await freshGame()
    game.startGame(false, 'guiling-353bc')
    game.step()
    expect(saved.get(KEY)).toBeUndefined()
    window.confirm = vi.fn(() => true)
    game.abandon()
    expect(game.store.view).toBe('result')
    expect(game.store.ui?.debrief?.verdict).toBe('abandoned')
    expect(saved.has(KEY)).toBe(false)
    hidePage()
    expect(saved.has(KEY)).toBe(false)
    expect(game.enterReplay()).toBe(true)
    expect(game.store.replay?.view.code.abandoned).toBe(true)
    const text = game.replayCodeText()
    expect(JSON.parse(text)).toMatchObject({ kind: 'aiwar-replay', abandoned: true })
    game.closeReplay()
    expect(game.store.view).toBe('result')
    game.backToTitle()
    expect(game.store.view).toBe('title')
    game.store.packId = 'chibi-208'
    game.store.difficulty = 'hell'
    expect(game.loadReplayCode(text)).toBeNull()
    expect(game.store.packId).toBe('guiling-353bc')
    expect(game.store.difficulty).toBe('normal')
    expect(game.store.replay?.view.code.abandoned).toBe(true)
    game.closeReplay()
    expect(game.store.view).toBe('title')
    expect(game.store.packId).toBe('chibi-208')
    expect(game.store.difficulty).toBe('hell')
  })

  it('损坏存档被标记且继续时原样保留，不会静默开新局覆盖', async () => {
    await freshGame()
    clickContinueHard()
    game.backToTitle()
    const broken = '{"v":1,"state":{"tick":2}}'
    saved.set(KEY, broken)
    game.checkSave()
    expect(game.store.savedPacks).toContain('guiling-353bc')
    expect(game.store.invalidPacks).toContain('guiling-353bc')
    game.startGame(true, 'guiling-353bc')
    expect(game.store.view).toBe('title')
    expect(saveRaw()).toBe(broken)
    expect(game.store.saveError).toMatch(/原存档未被改动/)
    hidePage()
    expect(saveRaw()).toBe(broken)
  })

  it('旧存档没有操作日志仍可续玩，但不再提供不可信的整局回放', async () => {
    await freshGame()
    clickContinueHard()
    game.backToTitle()
    const legacy = pendingSave()
    delete legacy.state.replayLog
    delete legacy.state.evidenceLog
    delete legacy.state.intelLeads
    delete legacy.deadlineAt
    saved.set(KEY, JSON.stringify(legacy))
    game.checkSave()
    expect(game.store.invalidPacks).not.toContain('guiling-353bc')
    game.startGame(true, 'guiling-353bc')
    expect(game.store.view).toBe('battle')
    expect(game.store.ui?.pendingNode).toBeTruthy()
    expect(game.canReplay()).toBe(false)
    // 旧档没有截止时刻时给出完整新窗口，但随即写回绝对截止时刻。
    expect(pendingSave().deadlineAt).toBeGreaterThan(Date.now())
    game.stop()
  })
})
