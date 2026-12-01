import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: './',
  plugins: [vue()],
  build: {
    target: 'es2018',
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // 按包拆 chunk：@aiwar/content 是十场战役的规则与文本，占了产物的绝大部分，
        // @aiwar/sim 是推演内核。只把 vue 拆出去时入口仍会到 560 kB（Vite 会在 500 kB
        // 告警）；把这两个 workspace 包也拆开，入口就只剩站点自己的代码。
        // 用函数形式而不写 { content: ['@aiwar/content'] }：workspace 包在 rollup 里
        // 解析成源码绝对路径，按 id 匹配比按包名匹配更稳，Windows 上也不会漏。
        // 这里是纯静态分包，不改加载时序，也不引入异步加载。
        manualChunks(id) {
          const path = id.replace(/\\/g, '/')
          if (!path.includes('node_modules')) {
            if (path.includes('/packages/content/')) return 'content'
            if (path.includes('/packages/sim/')) return 'sim'
            return undefined
          }
          // vue 连同 @vue/* 运行时一起进 vendor：它们是所有页面共享的基座
          if (path.includes('/node_modules/vue/') || path.includes('/node_modules/@vue/')) return 'vendor'
          return undefined
        },
      },
    },
  },
})
