<script setup lang="ts">
// 评级印章：S/A/B/C/D 显示为一方朱砂封泥印。
//
// 用 SVG 而不是位图：印章要在 44–96px 之间任意缩放，位图在 64px 以下会糊；
// 而且它天然是「剪影 + 一个字」，矢量比任何 AI 生成图都准。
// 外框用同色描边 + 轻微旋转，模拟盖章时没对齐的手感。
withDefaults(defineProps<{ grade: string; size?: number }>(), { size: 68 })
</script>

<template>
  <svg
    class="grade-seal"
    :width="size"
    :height="size"
    viewBox="0 0 100 100"
    role="img"
    :aria-label="'评级 ' + grade"
  >
    <g transform="rotate(-2.2 50 50)">
      <rect x="5" y="5" width="90" height="90" rx="5" fill="none" stroke="currentColor" stroke-width="3.4" />
      <rect x="13.5" y="13.5" width="73" height="73" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.72" />
      <text
        x="50"
        y="50"
        text-anchor="middle"
        dominant-baseline="central"
        font-size="52"
        font-weight="700"
        letter-spacing="1"
        fill="currentColor"
        style="font-family: var(--serif)"
      >{{ grade }}</text>
    </g>
  </svg>
</template>

<style scoped>
.grade-seal { color: var(--seal); flex: none; display: block; }
</style>
