import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(rootDir, 'data')

/**
 * 让 ./data/*.md 在 dev 与 build 两种模式下都能被运行时 fetch 读取：
 * - dev：中间件直接以 /data/xxx.md 提供文件（改了 md 刷新页面即生效）
 * - build：打包时把 md 复制到 dist/data，便于打包后继续热更新数据
 */
function markdownDataPlugin(): Plugin {
  let outDir = ''
  return {
    name: 'relic-markdown-data',
    configResolved(config: ResolvedConfig) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        // 带 ?raw / ?import 的是 Vite 的模块请求，交给 Vite 自行处理
        if (url.searchParams.has('raw') || url.searchParams.has('import') || url.searchParams.has('url')) {
          return next()
        }
        const matched = /^\/data\/([\w\-.]+\.md)$/.exec(decodeURIComponent(url.pathname))
        if (!matched) return next()
        const file = path.join(dataDir, matched[1])
        if (!file.startsWith(dataDir) || !fs.existsSync(file)) return next()
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        fs.createReadStream(file).pipe(res)
      })
    },
    closeBundle() {
      if (!outDir || !fs.existsSync(dataDir)) return
      const target = path.join(outDir, 'data')
      fs.mkdirSync(target, { recursive: true })
      for (const name of fs.readdirSync(dataDir)) {
        if (name.endsWith('.md')) {
          fs.copyFileSync(path.join(dataDir, name), path.join(target, name))
        }
      }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [vue(), markdownDataPlugin()],
  server: { port: 5180, open: false },
})
