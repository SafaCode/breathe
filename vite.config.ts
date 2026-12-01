import { defineConfig, type Plugin, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import handler from './api/dibh.js'

// Vercel discovers api/dibh.js in production. Use the same handler for local
// two-device rehearsal with both the dev server and the built preview.
function localRelay(): Plugin {
  const mount = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.split('?')[0] === '/dibh') {
        req.url = req.url.replace('/dibh', '/dibh/index.html')
      }
      next()
    })
    server.middlewares.use('/api/dibh', handler)
  }
  return { name: 'dibh-relay', configureServer: mount, configurePreviewServer: mount }
}

export default defineConfig({
  plugins: [react(), localRelay()],
  build: { rollupOptions: { input: { coach: 'index.html', dibh: 'dibh/index.html' } } },
})
