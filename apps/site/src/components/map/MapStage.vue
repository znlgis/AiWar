<script setup lang="ts">
import { computed, toRef } from 'vue'
import { store } from '../../store/game'
import type { UiState } from '../../store/project'
import { curvedRoadPath } from '../../store/mapGeometry'
import { useMapViewport } from '../../composables/useMapViewport'
import {
  armyLabelBoxes, boxesOf, layoutArmyLabels, placeCityLabels, placeRiverLabels, placeTerrainLabels,
} from '../../store/labelLayout'

// 正常对局读全局 store；回放视图传入只读帧，避免重演结果污染进行中的战局或存档。
const props = defineProps<{ ui?: UiState }>()
const ui = computed(() => props.ui ?? store.ui!)

const roads = computed(() => ui.value.roads.filter(r => {
  const a = ui.value.cities.find(c => c.id === r.from)
  const b = ui.value.cities.find(c => c.id === r.to)
  return !!a && !!b && (a.known || b.known)
}).map(r => ({
  ...r,
  // 道路走一条轻微弧线：直线在密集的路网上像网格，弧线更像手绘
  d: curvedRoadPath(r.x1, r.y1, r.x2, r.y2, r.kind === 'river' ? 0.05 : 0.07),
})))

// 视口状态与指针数学都在 composable 里：组件只负责把结果绑到 SVG 上
const {
  baseView, view, dragging, svgRef, unitScale, narrow,
  onWheel, onPointerDown, onPointerMove, onPointerUp, resetView, zoomButton,
} = useMapViewport(() => ({ w: ui.value.mapWidth, h: ui.value.mapHeight }))

const labelFs = computed(() => Math.round((narrow.value ? 12.5 : 13.5) * unitScale.value * 10) / 10)
const fsUnit = computed(() => Math.round(12.5 * unitScale.value * 10) / 10)
const fsTerrain = computed(() => Math.round(10.5 * unitScale.value * 10) / 10)
const fsRiver = computed(() => Math.round(11 * unitScale.value * 10) / 10)
const fsTrace = computed(() => Math.round(11.5 * unitScale.value * 10) / 10)

// 标签落点一次算完：城名要先知道部队名占在哪，地形名与河名又要避开前两者，
// 顺序是固定的，拆成互不相干的 computed 反而会重复算碰撞。
const labelLayout = computed(() => {
  const army = layoutArmyLabels(ui.value.armies, unitScale.value)
  const armyBoxes = armyLabelBoxes(army, id => ui.value.armies.find(a => a.id === id)?.name ?? '', unitScale.value)
  const cityLabels = placeCityLabels(ui.value.cities, {
    fs: labelFs.value,
    playerFaction: ui.value.playerFaction,
    armyBoxes,
  })
  // 城名与部队名占掉的区域：地形名与河名都要绕开
  const taken = [
    ...cityLabels.map(l => boxesOf([l], labelFs.value, () => ui.value.cities.find(c => c.id === l.id)?.name ?? '')[0]!),
    ...armyBoxes,
  ]
  const terrain = placeTerrainLabels(ui.value.terrain, unitScale.value, taken)
  const rivers = placeRiverLabels(roads.value, unitScale.value, taken)
  return { army, cityLabels, terrain, rivers }
})

const terrainLabels = computed(() => labelLayout.value.terrain)
const riverLabels = computed(() => labelLayout.value.rivers)

// 城名到落点的索引：模板按城邑 id 取，免得每次渲染都线性 find 一遍
const labelBox = computed(() => new Map(labelLayout.value.cityLabels.map(l => [l.id, l])))

// 部队标记直接采用布局结果：位置与标签偏移只有一份来源，
// 否则「算碰撞用的位置」和「画出来的位置」各算各的，避让等于没做。
const armyMarkers = computed(() => {
  const byId = new Map(labelLayout.value.army.map(it => [it.id, it]))
  return ui.value.armies.map(a => {
    const it = byId.get(a.id)
    return { ...a, x: it?.x ?? a.x, y: it?.y ?? a.y, labelY: it?.labelY ?? -22 }
  })
})

// 道路样式：ops 战役有 rail（津浦线）/mountain（山道）/water，全部落到默认灰会让
// 铁路看起来和土路一样。抽成纯函数，模板里也能直接调。
type RoadStyle = { stroke: string; width: number; dash?: string }
const ROAD_STYLES: Record<string, RoadStyle> = {
  river: { stroke: '#7fa3ad', width: 2.2 },
  water: { stroke: '#7fa3ad', width: 2 },
  pass: { stroke: '#9a7f5a', width: 1.6, dash: '6 4' },
  mountain: { stroke: '#9a7f5a', width: 1.6 },
  rail: { stroke: '#6f6a5f', width: 1.8, dash: '8 3' },
  road: { stroke: '#c4c1b6', width: 1.2 },
}
function roadStyle(kind: string): RoadStyle {
  return ROAD_STYLES[kind] ?? ROAD_STYLES.road!
}
</script>

<template>
  <div class="map-wrap" :class="{ dragging }">
    <svg
      ref="svgRef"
      class="map-svg"
      :viewBox="baseView.x + ' ' + baseView.y + ' ' + baseView.w + ' ' + baseView.h"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="势力范围图，可拖动缩放"
      @wheel="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="onPointerUp"
      @dblclick="resetView"
    >
      <rect :x="-40" :y="-40" :width="ui.mapWidth + 80" :height="ui.mapHeight + 80" fill="#f7f6f1" />
      <g :transform="'translate(' + view.x + ',' + view.y + ') scale(' + view.k + ')'">
        <!-- 地形层：山系笔触、河流、湖泊。压在势力区之下，先读地理再读战线 -->
        <g class="terrain">
          <template v-for="t in ui.terrain" :key="t.key">
            <path
              v-if="t.kind === 'lake' || t.kind === 'coast'"
              :d="t.d"
              fill="#dbe6ea"
              fill-opacity="0.55"
              stroke="#9fb8c0"
              stroke-opacity="0.5"
              stroke-width="0.8"
            />
            <path
              v-else-if="t.kind === 'ridge'"
              :d="t.d"
              fill="none"
              stroke="#a89c86"
              stroke-opacity="0.35"
              stroke-width="1"
            />
            <path
              v-else
              :d="t.d"
              fill="none"
              :stroke="t.kind === 'pass' ? '#9a7f5a' : '#7fa3ad'"
              :stroke-opacity="t.kind === 'pass' ? 0.75 : 0.85"
              :stroke-width="t.weight === 3 ? 2 : t.weight === 2 ? 1.4 : 1"
              :stroke-dasharray="t.kind === 'pass' ? '5 4' : undefined"
              stroke-linecap="round"
            />
            <path
              v-if="t.kind === 'ridge' && t.hatch"
              :d="t.hatch"
              fill="none"
              stroke="#9c8f78"
              stroke-opacity="0.7"
              stroke-width="1.3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </template>
          <text
            v-for="t in terrainLabels"
            :key="t.key + '-label'"
            class="terrain-label"
            :x="t.labelAt!.x"
            :y="t.labelAt!.y"
            text-anchor="middle"
            :font-size="fsTerrain"
            fill="#5f6d73"
          >{{ t.name }}</text>
        </g>
        <g>
          <!-- 势力区按「最近城邑」划分：同势力相邻格只填色不描边，接成一片；
               描边会在格子之间留下接缝，看着像一堆泡泡而不是疆域。 -->
          <template v-for="area in ui.areas" :key="area.faction">
            <path
              v-for="cell in area.cells"
              :key="cell.key"
              :d="cell.path"
              :fill="area.color"
              fill-opacity="0.13"
              :stroke="area.color"
              stroke-opacity="0.13"
              stroke-width="2.5"
              stroke-linejoin="round"
            />
          </template>
        </g>
        <g>
          <path
            v-for="r in roads"
            :key="r.id"
            :d="r.d"
            fill="none"
            :stroke="roadStyle(r.kind).stroke"
            :stroke-width="roadStyle(r.kind).width"
            :stroke-dasharray="roadStyle(r.kind).dash"
            stroke-linecap="round"
          />
          <text v-for="r in riverLabels" :key="r.id + '-label'"
            class="river-label" :x="r.labelAt!.x" :y="r.labelAt!.y" :font-size="fsRiver" fill="#4c6f7a" text-anchor="middle">{{ r.name }}</text>
        </g>
        <g>
          <g v-for="c in ui.cities" :key="c.id" :transform="'translate(' + c.x + ',' + c.y + ')'">
            <template v-if="c.known || c.owner === ui.playerFaction">
              <circle v-if="c.kind === 'capital'" r="7.5" :fill="c.color" stroke="#fffdf8" stroke-width="2" />
              <rect v-else-if="c.kind === 'fort'" x="-5" y="-5" width="10" height="10" :fill="c.color" stroke="#fffdf8" stroke-width="2" />
              <circle v-else r="5.2" :fill="c.color" stroke="#fffdf8" stroke-width="1.8" />
              <circle v-if="c.besieged" r="13" fill="none" :stroke="c.color" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.8" />
              <text
                v-if="labelBox.get(c.id)"
                class="city-label"
                :x="labelBox.get(c.id)!.x - c.x"
                :y="labelBox.get(c.id)!.y - c.y"
                :text-anchor="labelBox.get(c.id)!.anchor"
                :font-size="labelFs" fill="#24262a" font-weight="600"
              >{{ c.name }}</text>
            </template>
            <template v-else>
              <circle r="4.5" fill="#d6d3c9" stroke="#bdb9ad" stroke-width="1" stroke-dasharray="2 2" />
              <text y="20" text-anchor="middle" :font-size="fsRiver" fill="#7d7a72">?</text>
            </template>
          </g>
        </g>
        <g>
          <g v-for="t in ui.traces" :key="t.id" :transform="'translate(' + t.x + ',' + t.y + ')'">
            <circle r="17" fill="none" :stroke="ui.traceColor" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.75" />
            <text class="trace-label" y="-24" text-anchor="middle" :font-size="fsTrace" :fill="ui.traceColor">{{ ui.enemyLabel }} · {{ t.text }}</text>
          </g>
        </g>
        <g>
          <g v-for="a in armyMarkers" :key="a.id" :transform="'translate(' + a.x + ',' + a.y + ')'">
            <circle r="15" fill="#fffdf8" :stroke="ui.playerColor" stroke-width="2" />
            <circle r="5" :fill="ui.playerColor" />
            <text class="unit-label" :y="a.labelY" text-anchor="middle" :font-size="fsUnit" fill="#24586f" font-weight="600">{{ a.name }}</text>
          </g>
        </g>
      </g>
    </svg>

    <div class="map-tools">
      <button type="button" aria-label="放大" @click="zoomButton(1.3)">+</button>
      <button type="button" aria-label="缩小" @click="zoomButton(1 / 1.3)">−</button>
      <button type="button" class="reset" aria-label="复位" @click="resetView">复位</button>
    </div>
    <p class="map-hint">拖动平移 · 滚轮 / 双指缩放 · 双击复位</p>
  </div>
</template>

<style scoped>
.map-wrap { position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background: #f7f6f1; overflow: hidden; }
.map-wrap.dragging { cursor: grabbing; }
.map-svg { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; user-select: none; }
.terrain { pointer-events: none; }
.terrain-label { font-family: var(--font); user-select: none; letter-spacing: .16em; opacity: .8; }
.map-svg:active { cursor: grabbing; }
text { font-family: var(--font); user-select: none; }
.map-tools { position: absolute; right: 12px; bottom: 12px; display: flex; gap: 6px; align-items: center; }
.map-tools button {
  width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--line-2);
  background: rgba(255, 253, 248, 0.94); color: var(--ink-2); font-size: 17px; line-height: 1;
  display: flex; align-items: center; justify-content: center;
}
.map-tools button.reset { width: auto; padding: 0 10px; font-size: 12px; }
.map-tools button:hover { border-color: var(--ink-3); }
/* 部队卡片在 left:12px/top:12px（BattleView），提示文字必须让开，否则宽屏上两段文字叠在一起 */
.map-hint { position: absolute; left: 12px; bottom: 10px; margin: 0; font-size: 11px; color: var(--ink-3); background: rgba(255, 253, 248, 0.82); border-radius: 6px; padding: 2px 7px; pointer-events: none; }
@media (max-width: 860px) {
  /* 字号已按容器宽度反算（见 useMapViewport 里的 unitScale），不再用 CSS 覆盖：
     这里改的是用户单位，会被 viewBox 缩放抵消，等于没改。 */
  .map-hint { display: none; }
  .map-tools { right: 8px; bottom: 8px; }
}
</style>
