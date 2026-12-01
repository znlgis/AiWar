import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'

/** 视口矩形，直接喂给 SVG 的 viewBox */
export interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

/** 缩放下限 1 让地图至少铺满容器；上限 4.5 再多标签就开始糊、拖动也会过冲 */
const MIN_K = 1
const MAX_K = 4.5

export interface MapViewport {
  baseView: ComputedRef<ViewBox>
  view: { x: number; y: number; k: number }
  dragging: Ref<boolean>
  svgRef: Ref<SVGSVGElement | null>
  containerWidth: Ref<number>
  unitScale: ComputedRef<number>
  narrow: ComputedRef<boolean>
  onWheel: (e: WheelEvent) => void
  onPointerDown: (e: PointerEvent) => void
  onPointerMove: (e: PointerEvent) => void
  onPointerUp: (e: PointerEvent) => void
  resetView: () => void
  zoomButton: (factor: number) => void
}

/**
 * 地图视口：平移、缩放（滚轮 / 双指 / 按钮 / 双击复位）+ 容器尺寸观测。
 *
 * 从 MapStage.vue 抽出来是因为这里是状态与指针数学，和「画什么」无关；
 * 组件里那条超长 script 一半体积都花在它上面。行为与拆分前逐值一致。
 */
export function useMapViewport(dims: () => { w: number; h: number }): MapViewport {
  // 视野按战役地图尺寸推导：写死 900×540 会把四渡赤水的皎平渡等南部城邑裁在画外
  const baseView = computed<ViewBox>(() => {
    const w = dims().w || 1000
    const h = dims().h || 700
    const pad = Math.round(Math.min(w, h) * 0.07)
    return { x: -pad, y: -pad, w: w + pad * 2, h: h + pad * 2 }
  })

  const view = reactive({ x: 0, y: 0, k: 1 })
  const svgRef = ref<SVGSVGElement | null>(null)
  const dragging = ref(false)
  const pointers = new Map<number, { x: number; y: number }>()
  let pinchStart: { dist: number; k: number; cx: number; cy: number; tx: number; ty: number } | null = null

  // —— 字号随容器反算 ——
  // SVG 的 viewBox 是地图坐标系（约 1000×700），字号写死 13.5 会被整体缩放：
  // 390px 手机上实际只有 5px 出头，靠 @media 调 CSS 字号没用（那改的是用户单位）。
  // 所以先量容器实际宽度，再按「想要的 CSS 像素 / 缩放比」反算用户单位。
  const containerWidth = ref(0)
  const unitScale = computed(() => {
    const w = containerWidth.value
    const boxW = baseView.value.w
    if (!w || !boxW) return 1
    // 夹住上下限，避免极端容器宽度把字放大成标题
    return Math.max(0.8, Math.min(4, boxW / w))
  })
  const narrow = computed(() => containerWidth.value > 0 && containerWidth.value < 520)

  function clampView(): void {
    const { x: vx, y: vy, w, h } = baseView.value
    const k = Math.min(MAX_K, Math.max(MIN_K, view.k))
    view.k = k
    view.x = Math.min(vx - k * vx, Math.max(vx + w - k * (vx + w), view.x))
    view.y = Math.min(vy - k * vy, Math.max(vy + h - k * (vy + h), view.y))
  }

  function svgPoint(evt: { clientX: number; clientY: number }): { x: number; y: number } {
    const svg = svgRef.value
    if (!svg) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = evt.clientX
    pt.y = evt.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return { x: 0, y: 0 }
    const p = pt.matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  function zoomAt(cx: number, cy: number, factor: number): void {
    const next = Math.min(MAX_K, Math.max(MIN_K, view.k * factor))
    if (next === view.k) return
    const px = (cx - view.x) / view.k
    const py = (cy - view.y) / view.k
    view.k = next
    view.x = cx - px * next
    view.y = cy - py * next
    clampView()
  }

  function onWheel(e: WheelEvent): void {
    // 滚轮只用于缩放：不拦下的话页面会跟着滚，地图却没动
    e.preventDefault()
    const p = svgPoint(e)
    zoomAt(p.x, p.y, e.deltaY < 0 ? 1.18 : 1 / 1.18)
  }

  function onPointerDown(e: PointerEvent): void {
    const el = e.currentTarget as SVGSVGElement
    // 捕获指针：手指拖出地图边界时仍能收到 move/up，否则拖到边缘就断
    el.setPointerCapture?.(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    dragging.value = true
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      if (a && b) {
        const mid = svgPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 })
        pinchStart = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          k: view.k,
          cx: mid.x,
          cy: mid.y,
          tx: view.x,
          ty: view.y,
        }
      }
    }
  }

  function onPointerMove(e: PointerEvent): void {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 2 && pinchStart) {
      const [a, b] = [...pointers.values()]
      if (!a || !b) return
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const nextK = Math.min(MAX_K, Math.max(MIN_K, pinchStart.k * (dist / Math.max(1, pinchStart.dist))))
      const px = (pinchStart.cx - pinchStart.tx) / pinchStart.k
      const py = (pinchStart.cy - pinchStart.ty) / pinchStart.k
      view.k = nextK
      view.x = pinchStart.cx - px * nextK
      view.y = pinchStart.cy - py * nextK
      clampView()
      return
    }
    if (pointers.size !== 1) return
    const svg = svgRef.value
    if (!svg) return
    const ctm = svg.getScreenCTM()
    if (!ctm) return
    const scale = ctm.a || 1
    view.x += (e.clientX - prev.x) / scale
    view.y += (e.clientY - prev.y) / scale
    clampView()
  }

  function onPointerUp(e: PointerEvent): void {
    pointers.delete(e.pointerId)
    if (pointers.size < 2) pinchStart = null
    if (pointers.size === 0) dragging.value = false
  }

  function resetView(): void {
    view.x = 0
    view.y = 0
    view.k = 1
  }

  function zoomButton(factor: number): void {
    const v = baseView.value
    zoomAt(v.x + v.w / 2, v.y + v.h / 2, factor)
  }

  // 容器宽度观测：ResizeObserver 缺失（老 Safari）时退回 window.resize
  let resizeObserver: ResizeObserver | null = null
  let onWindowResize: (() => void) | null = null
  onMounted(() => {
    const el = svgRef.value
    if (!el) return
    const measure = () => {
      containerWidth.value = el.getBoundingClientRect().width
    }
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      // 只在宽度真的变化时写回，避免观察 → 重排 → 再观察的回环
      resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const next = entry.contentRect.width
          if (Math.abs(next - containerWidth.value) > 0.5) containerWidth.value = next
        }
      })
      resizeObserver.observe(el)
    } else {
      onWindowResize = measure
      window.addEventListener('resize', onWindowResize)
    }
  })

  onBeforeUnmount(() => {
    pointers.clear()
    resizeObserver?.disconnect()
    resizeObserver = null
    if (onWindowResize) {
      window.removeEventListener('resize', onWindowResize)
      onWindowResize = null
    }
  })

  return {
    baseView,
    view,
    dragging,
    svgRef,
    containerWidth,
    unitScale,
    narrow,
    onWheel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    resetView,
    zoomButton,
  }
}
