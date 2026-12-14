import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, type Plugin } from 'vite'

/** Archivos públicos compartidos con el bot (logos de las empresas). */
const PUBLICO_NUCLEO = resolve(import.meta.dirname, '..', 'nucleo', 'public')

const TIPOS: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' }

/**
 * Sirve `nucleo/public/` como si estuviera en `web/public/` (ej. /logos/duoprint.png):
 * en desarrollo los entrega el servidor de Vite y al compilar se copian a `dist/`.
 */
function publicoDelNucleo(): Plugin {
  return {
    name: 'publico-del-nucleo',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const ruta = decodeURIComponent((req.url ?? '').split('?')[0])
        const archivo = resolve(PUBLICO_NUCLEO, `.${ruta}`)
        const tipo = TIPOS[extname(archivo).toLowerCase()]
        if (!tipo || !archivo.startsWith(PUBLICO_NUCLEO + sep) || !existsSync(archivo) || !statSync(archivo).isFile()) return next()
        res.setHeader('Content-Type', tipo)
        createReadStream(archivo).pipe(res)
      })
    },
    writeBundle(opciones) {
      if (opciones.dir) cpSync(PUBLICO_NUCLEO, opciones.dir, { recursive: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // En desarrollo, la API del historial la atiende el bot (pnpm servidor). PUERTO: el mismo de bot/.env.
  server: { proxy: { '/api': `http://localhost:${process.env.PUERTO ?? 3001}` } },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    publicoDelNucleo(),
  ],
})
