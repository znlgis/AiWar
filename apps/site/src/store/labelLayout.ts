// 战役地图的标签布局：城名、部队名、地形名与河名各自画在哪里。
//
// 这些逻辑看着只是「摆文字」，实际全是碰撞计算：城邑一密（淮海、淝水寿阳周边）
// 名字就会互相压住。它跟 Vue 无关、跟 SVG 也无关，只依赖坐标与字号，
// 所以从 MapStage.vue 里独立出来当纯函数：组件管渲染与事件，这里管落点。
// 拆分时逐项保留了原来的常量与试放顺序（四个候选位、12% 重叠阈值、60% 代价上限），
// 落点与拆分前一致。

export interface Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface LabelAnchor {
  x: number
  y: number
  anchor: string
}

export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1)
  return w > 0 && h > 0 ? w * h : 0
}

function boxArea(b: Box): number {
  return (b.x2 - b.x1) * (b.y2 - b.y1)
}

/**
 * 文字 → 估算包围盒。
 * spacing 是 CSS 的 letter-spacing（.terrain-label 为 .16em）：不算进去盒子会比
 * 真实文字窄一截，边缘的重叠会被漏判——实测正好差 15%。
 */
export function boxesOf(
  labels: readonly LabelAnchor[],
  fs: number,
  textOf: (l: LabelAnchor) => string,
  spacing = 0,
): Box[] {
  const pad = Math.max(3, fs * 0.35)
  return labels.map(l => {
    const w = textOf(l).length * fs * (1 + spacing) + pad
    // 真实渲染高度含行高（约 1.3em），只按字号估算会让盒子偏小、把重叠判轻
    const h = fs * 1.3 + pad
    const left = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2
    const top = l.y - h * 0.8
    return { x1: left, y1: top, x2: left + w, y2: top + h }
  })
}

export interface ArmyInput {
  id: string
  name: string
  x: number
  y: number
}

export interface ArmyLabel {
  id: string
  x: number
  y: number
  labelY: number
}

/**
 * 部队名布局：同城多军先扇形排开；不同城的标签挨太近时再换一侧。
 * 只按「同一坐标」分组是不够的——两座城离得近时，两个都在 -22 偏移的
 * 部队名会纵向叠上（实测「齐城军」压「轻车」），所以落位前还要查一次碰撞。
 */
export function layoutArmyLabels(armies: readonly ArmyInput[], unitScale: number): ArmyLabel[] {
  const fs = Math.round(12.5 * unitScale * 10) / 10
  const seen = new Map<string, number>()
  const totals = new Map<string, number>()
  for (const a of armies) {
    const key = Math.round(a.x) + ':' + Math.round(a.y)
    totals.set(key, (totals.get(key) ?? 0) + 1)
  }
  const taken: Box[] = []
  const items: ArmyLabel[] = []
  for (const a of armies) {
    const key = Math.round(a.x) + ':' + Math.round(a.y)
    const index = seen.get(key) ?? 0
    seen.set(key, index + 1)
    const total = totals.get(key) ?? 1
    // 扇形间距跟着标签宽度走：写死 34 而手机字号已到 35，两个名会直接叠上
    const span = Math.max(34, a.name.length * fs * 1.15)
    const x = total <= 1 ? a.x : a.x + (index - (total - 1) / 2) * span
    const preferred = total <= 1 ? -22 : index % 2 === 0 ? -22 : 32
    // 依次试：原侧 → 另一侧 → 更远的上/下
    const options = [preferred, preferred > 0 ? -22 : 32, -fs * 1.6 - 22, fs * 1.6 + 32]
    let chosen = preferred
    for (const dy of options) {
      const box = boxesOf([{ x, y: a.y + dy, anchor: 'middle' }], fs, () => a.name)[0]!
      const area = boxArea(box)
      let clash = false
      for (const other of taken) {
        if (overlapArea(box, other) > Math.min(area, boxArea(other)) * 0.12) {
          clash = true
          break
        }
      }
      if (!clash) {
        chosen = dy
        taken.push(box)
        break
      }
    }
    items.push({ id: a.id, x, y: a.y, labelY: chosen })
  }
  return items
}

/** 部队名占用的盒子：城名与地形名都要把它们当禁区 */
export function armyLabelBoxes(
  layout: readonly ArmyLabel[],
  nameOf: (id: string) => string,
  unitScale: number,
): Box[] {
  const fs = Math.round(12.5 * unitScale * 10) / 10
  return layout.map(it => boxesOf([{ x: it.x, y: it.y + it.labelY, anchor: 'middle' }], fs, () => nameOf(it.id))[0]!)
}

export interface CityInput {
  id: string
  name: string
  x: number
  y: number
  kind: string
  known: boolean
  besieged: boolean
  owner: string
}

export interface CityLabel {
  id: string
  x: number
  y: number
  anchor: string
}

/**
 * 城名布局：按优先级依次放置，每个城试下/上/右/左四个候选位，取重叠代价最小的；
 * 四个位置都压得厉害时仍保留城邑标记、放弃文字，避免糊成一团。
 */
export function placeCityLabels(
  cities: readonly CityInput[],
  opts: { fs: number; playerFaction: string; armyBoxes: readonly Box[] },
): CityLabel[] {
  const { fs, playerFaction, armyBoxes } = opts
  const placed: Box[] = []
  const labels: CityLabel[] = []
  // 都城 > 被围 > 己方 > 其它：重要的先挑位置，密集时被牺牲的是次要城名
  const priority = (c: CityInput): number => (c.kind === 'capital' ? 0 : c.besieged ? 1 : c.owner === playerFaction ? 2 : 3)
  const list = cities
    .filter(c => c.known || c.owner === playerFaction)
    .slice()
    .sort((a, b) => priority(a) - priority(b))
  // 碰撞检测必须用实际渲染的字号，否则算出来的框和画出来的字对不上
  const pad = Math.max(4, fs * 0.45)
  for (const c of list) {
    const w = c.name.length * fs + pad
    const h = fs + pad
    const candidates = [
      { dx: 0, dy: 12 + h, anchor: 'middle' }, // 正下方
      { dx: 0, dy: -10 - h, anchor: 'middle' }, // 正上方
      { dx: 10, dy: -h / 2, anchor: 'start' }, // 右侧
      { dx: -10, dy: -h / 2, anchor: 'end' }, // 左侧
    ]
    let best: { box: Box; x: number; y: number; anchor: string; cost: number } | null = null
    for (const cand of candidates) {
      const left = cand.anchor === 'start' ? c.x + cand.dx : cand.anchor === 'end' ? c.x + cand.dx - w : c.x - w / 2
      const top = c.y + cand.dy
      const box: Box = { x1: left, y1: top, x2: left + w, y2: top + h }
      // 代价 = 与已放城名的重叠 + 部队名（×2）+ 其它城邑标记（半径 8，×3）
      let cost = placed.reduce((sum, r) => sum + overlapArea(box, r), 0)
      for (const unitBox of armyBoxes) cost += overlapArea(box, unitBox) * 2
      for (const other of list) {
        if (other.id === c.id) continue
        const marker: Box = { x1: other.x - 8, y1: other.y - 8, x2: other.x + 8, y2: other.y + 8 }
        cost += overlapArea(box, marker) * 3
      }
      if (!best || cost < best.cost) best = { box, x: left, y: top + h - 6, anchor: cand.anchor, cost }
    }
    if (!best) continue
    // 代价超过标签面积的 60% 就不画文字（标记仍在），否则字会压成一团
    if (best.cost > w * h * 0.6) continue
    placed.push(best.box)
    // middle 锚点直接用城邑 x；左右两侧才用盒子的真实边缘
    labels.push({
      id: c.id,
      x: best.anchor === 'middle' ? c.x : best.x + (best.anchor === 'end' ? w : 0),
      y: best.y,
      anchor: best.anchor,
    })
  }
  return labels
}

export interface TerrainInput {
  key: string
  kind: string
  name?: string
  labelAt?: { x: number; y: number }
}

export interface RoadInput {
  id: string
  kind: string
  name?: string
  x1: number
  y1: number
  x2: number
  y2: number
}

// 地形名与河名共用一个顺序分配器：它们原先各算各的，
// 「太行东麓」（山脊）和「太行东麓道」（关隘）会并排叠着，因为两者都只避让城名。
// 序号顺序 = 绘制顺序，先到先得；近处优先，远处兜底。
const NUDGES: readonly { dx: number; dy: number }[] = [
  { dx: 0, dy: 0 },
  { dx: 0, dy: -1.4 }, { dx: 0, dy: 1.4 },
  { dx: 1.8, dy: 0 }, { dx: -1.8, dy: 0 },
  { dx: 0, dy: -2.8 }, { dx: 0, dy: 2.8 },
  { dx: 3.2, dy: -1.4 }, { dx: -3.2, dy: -1.4 },
  { dx: 3.2, dy: 1.4 }, { dx: -3.2, dy: 1.4 },
]

/**
 * 在 taken（已占区域）里给一个标签找位置：挨个试 NUDGES，第一个不压住的就占用。
 * 重叠按「较小一方面积」计：只按候选自身面积算，长地名压住短地名时比例会被摊薄
 * （实测「邢」被压 21% 却因长名面积大而放行）。
 */
function tryPlace(
  base: { x: number; y: number },
  fs: number,
  spacing: number,
  text: string,
  taken: Box[],
): { x: number; y: number } | null {
  for (const n of NUDGES) {
    const spot = { x: base.x + n.dx * fs, y: base.y + n.dy * fs }
    const box = boxesOf([{ x: spot.x, y: spot.y, anchor: 'middle' }], fs, () => text, spacing)[0]!
    const area = boxArea(box)
    let blocked = false
    for (const other of taken) {
      if (overlapArea(box, other) > Math.min(area, boxArea(other)) * 0.12) {
        blocked = true
        break
      }
    }
    if (blocked) continue
    taken.push(box)
    return spot
  }
  // 放不下就整条不画：少一个地名，好过两行字叠成墨块
  return null
}

/** 地形名：从 labelAt 略偏右下起排，避免直接压在山脊线上 */
export function placeTerrainLabels<T extends TerrainInput>(
  terrain: readonly T[],
  unitScale: number,
  taken: Box[],
): Array<T & { labelAt: { x: number; y: number } }> {
  const fs = Math.round(10.5 * unitScale * 10) / 10
  const out: Array<T & { labelAt: { x: number; y: number } }> = []
  for (const t of terrain) {
    if (!t.labelAt || !t.name) continue
    const spot = tryPlace({ x: t.labelAt.x + 2, y: t.labelAt.y - 7 }, fs, 0.16, t.name, taken)
    if (spot) out.push({ ...t, labelAt: spot })
  }
  return out
}

/** 河名：以河段中点为基准，略上移避免压在河道线上 */
export function placeRiverLabels<T extends RoadInput>(
  roads: readonly T[],
  unitScale: number,
  taken: Box[],
): Array<T & { labelAt: { x: number; y: number } }> {
  const fs = Math.round(11 * unitScale * 10) / 10
  const out: Array<T & { labelAt: { x: number; y: number } }> = []
  for (const r of roads) {
    if (r.kind !== 'river' || !r.name) continue
    const spot = tryPlace({ x: (r.x1 + r.x2) / 2, y: (r.y1 + r.y2) / 2 - 5 }, fs, 0, r.name, taken)
    if (spot) out.push({ ...r, labelAt: spot })
  }
  return out
}
