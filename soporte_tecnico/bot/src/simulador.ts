// Simulador: conversa con el bot en la terminal, sin Chatwoot.
// Lee los artículos de Supabase (solo lectura); los casos y consultas quedan en memoria.
//
//   pnpm bot:probar
//   pnpm bot:probar < mensajes.txt     (un mensaje por línea)

import { createInterface } from 'node:readline'
import { ErrorDeConfiguracion, leerConfigIA, leerConfigSupabase } from './config.ts'
import { crearConocimiento } from './conocimiento/conocimiento.ts'
import { crearRegistroEnMemoria } from './conocimiento/registro-memoria.ts'
import { atenderCambioDeEstado, atenderMensaje } from './conversacion/flujo.ts'
import type { Mensajero } from './conversacion/tipos.ts'
import { crearMotorBusqueda } from './motor/busqueda.ts'
import { crearInterpreteIA } from './motor/ia.ts'
import { crearClienteSupabase } from './supabase.ts'

const CONVERSACION = 1

const conversacion = { estado: 'pending' as 'pending' | 'open' | 'resolved' }
const mensajero: Mensajero = {
  async enviarTexto(_id, texto) {
    console.log(`\n🤖 ${texto.replaceAll('\n', '\n   ')}\n`)
  },
  async notaPrivada(_id, texto) {
    console.log(`\n📝 Nota privada para el asesor:\n   ${texto.replaceAll('\n', '\n   ')}\n`)
  },
  async cambiarEstado(_id, nuevo) {
    conversacion.estado = nuevo
    console.log(nuevo === 'open' ? '👤 [La conversación pasa a un asesor]\n' : '✅ [Conversación resuelta]\n')
  },
}

let conocimiento
try {
  conocimiento = crearConocimiento(crearClienteSupabase(leerConfigSupabase()))
} catch (error) {
  if (error instanceof ErrorDeConfiguracion) {
    console.error(error.message)
    process.exit(1)
  }
  throw error
}
const registro = crearRegistroEnMemoria()
const registrarError = (m: string) => console.error(`⚠️ ${m}`)
const configIA = leerConfigIA()
const deps = {
  conocimiento,
  registro,
  mensajero,
  motor: crearMotorBusqueda(conocimiento),
  interprete: configIA ? crearInterpreteIA(configIA, registrarError) : undefined,
  registrarError,
}

const consola = createInterface({ input: process.stdin, output: process.stdout })
console.log('Simulador del bot de soporte. Escribe como si fueras el cliente ("salir" para terminar).\n' +
  'Cuando la tenga un asesor, escribe "resolver" para cerrarla y empezar otro caso.\n')

console.log(`IA: ${configIA?.modelo ?? 'apagada (falta ANTHROPIC_API_KEY)'}\n`)

let idMensaje = 0
const interactivo = process.stdin.isTTY === true
consola.setPrompt('🧑 ')
if (interactivo) consola.prompt()
for await (const texto of consola) {
  if (texto.trim().toLowerCase() === 'salir') break
  if (!interactivo) console.log(`🧑 ${texto}`)
  if (conversacion.estado === 'open') {
    if (texto.trim().toLowerCase() === 'resolver') {
      await atenderCambioDeEstado(CONVERSACION, 'resolved', deps)
      await mensajero.cambiarEstado(CONVERSACION, 'resolved')
    } else console.log('(La conversación la tiene un asesor: lo lee él y el bot no responde.)\n')
    if (interactivo) consola.prompt()
    continue
  }
  // Como en Chatwoot: un mensaje nuevo en una conversación resuelta vuelve a "pending".
  conversacion.estado = 'pending'
  await atenderMensaje({ id: ++idMensaje, conversacionId: CONVERSACION, inboxId: 1, texto, adjuntos: 0 }, deps)
  if (interactivo) consola.prompt()
}
consola.close()
