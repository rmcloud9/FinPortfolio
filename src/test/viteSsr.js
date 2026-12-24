// Test helper: loads the app's real source files (including .jsx and CSS imports) inside Node, using Vite's
// own server-side loader, so components can be rendered to HTML in tests without a browser and without any
// extra test library. Used only by *.test.js files.
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

export async function createSsrLoader() {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const server = await createServer({
    root,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  return {
    // load('/src/pages/SomePage.jsx') -> the module's exports
    load: (path) => server.ssrLoadModule(path),
    close: () => server.close(),
  }
}
