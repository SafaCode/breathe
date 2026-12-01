import { defineConfig, type Plugin, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import handler from './api/dibh.js'

// Vercel discovers api/dibh.js in production. Use the same handler for local
// two-device rehearsal with both the dev server and the built preview.
function localRelay(): Plugin {
  const mount = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req, _res, next) => {
      const path = req.url?.split('?')[0]
      if (path === '/dibh' || path === '/4dct') {
        req.url = req.url?.replace(path, path + '/index.html')
      }
      next()
    })
    server.middlewares.use('/api/dibh', handler)
  }
  return { name: 'dibh-relay', configureServer: mount, configurePreviewServer: mount }
}

export default defineConfig({
  plugins: [react(), localRelay()],
  build: { rollupOptions: { input: { home: 'index.html', coach: '4dct/index.html', dibh: 'dibh/index.html' } } },
})
