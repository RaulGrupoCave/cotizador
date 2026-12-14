import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { abrirAlmacen } from './almacen'
import { procesarEvento } from './bot'
import { leerEjecutivo, leerIA } from './config'
import { crearInterpreteIA } from './ia'
import type { Mensajero } from './mensajero'
import { CARPETA_PUBLICA } from '@cotizador/nucleo/disco'

// Simulador local: conversa con el bot en la terminal, sin Chatwoot ni WhatsApp.
// Los PDF se guardan en bot/datos/pdfs/. Uso: pnpm bot:probar

const carpetaPdfs = resolve(import.meta.dirname, 'datos', 'pdfs')
const almacen = abrirAlmacen(':memory:')
const CONVERSACION = 1
const ia = leerIA()
const interprete = ia && crearInterpreteIA(ia)

const mensajero: Mensajero = {
  async enviarTexto(_id, texto) {
    console.log(`\n🤖 ${texto.replaceAll('\n', '\n   ')}\n`)
  },
  async enviarPdf(_id, texto, pdf, nombreArchivo) {
    mkdirSync(carpetaPdfs, { recursive: true })
    const ruta = join(carpetaPdfs, nombreArchivo)
    writeFileSync(ruta, pdf)
    console.log(`\n🤖 ${texto.replaceAll('\n', '\n   ')}\n📎 PDF guardado en: ${ruta}\n`)
  },
  async pasarAHumano(_id, motivo) {
    console.log(`\n👤 [La conversación pasaría a un asesor: ${motivo}]\n`)
  },
}

const consola = createInterface({ input: process.stdin, output: process.stdout })
console.log('Simulador del bot de cotizaciones. Escribe como si fueras el cliente ("salir" para terminar).')
console.log(ia ? `IA: ${ia.modelo}\n` : 'Sin IA: falta ANTHROPIC_API_KEY en bot/.env\n')

let idMensaje = 0
consola.setPrompt('🧑 ')
consola.prompt()
for await (const texto of consola) {
  if (texto.trim().toLowerCase() === 'salir') break
  if (!process.stdin.isTTY) console.log(texto) // al pasar mensajes con un archivo, mostrarlos
  await procesarEvento(
    {
      event: 'message_created',
      id: ++idMensaje,
      content: texto,
      message_type: 'incoming',
      private: false,
      conversation: { id: CONVERSACION, status: 'pending' },
    },
    {
      almacen,
      mensajero,
      carpetaPublica: CARPETA_PUBLICA,
      ejecutivo: leerEjecutivo(),
      interprete,
      registrarError: (m) => console.error(`⚠️ ${m}`),
    },
  )
  consola.prompt()
}
consola.close()
almacen.cerrar()
