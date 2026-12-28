import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function attachVercelResponseHelpers(res) {
  res.status = (code) => {
    res.statusCode = code
    return res
  }
  res.json = (payload) => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
    }
    res.end(JSON.stringify(payload))
    return res
  }
  return res
}

function localApiDevPlugin(mode) {
  return {
    name: 'gatevaani-local-api',
    apply: 'serve',
    configureServer(server) {
      const loaded = loadEnv(mode, process.cwd(), '')
      const serverKeys = [
        'GEMINI_API_KEY',
        'GEMINI_MODEL',
        'VITE_SUPABASE_URL',
        'VITE_SUPABASE_ANON_KEY',
        'SUPABASE_URL',
        'SUPABASE_ANON_KEY',
      ]
      for (const key of serverKeys) {
        if (!process.env[key] && loaded[key]) {
          process.env[key] = loaded[key]
        }
      }

      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url ? req.url.split('?')[0] : ''
        if (pathname !== '/api/parse-voice') {
          next()
          return
        }

        const wrappedRes = attachVercelResponseHelpers(res)
        try {
          req.body = await readJsonBody(req)
        } catch {
          wrappedRes.status(400).json({ error: 'Invalid JSON request body.' })
          return
        }

        try {
          const mod = await server.ssrLoadModule('/api/parse-voice.js')
          await mod.default(req, wrappedRes)
        } catch (err) {
          console.error('[local-api] /api/parse-voice error:', err)
          if (!wrappedRes.headersSent) {
            wrappedRes.status(500).json({ error: err?.message || 'Local API handler error.' })
          }
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    localApiDevPlugin(mode),
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
      manifest: {
        name: 'GateVaani',
        short_name: 'GateVaani',
        description: 'Voice-first society gate entry PWA',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0f172a',
        orientation: 'portrait',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
}))
