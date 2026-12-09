// Nota privada para el asesor cuando el bot le pasa la conversación. Función pura.

import type { Articulo, Caso, Motivo } from './tipos.ts'

const MOTIVOS: Record<Motivo, string> = {
  cliente_lo_pidio: 'El cliente pidió hablar con un asesor.',
  sin_articulo: 'El bot no encontró una solución para lo que contó el cliente.',
  no_funciono: 'Los pasos del bot no resolvieron el problema.',
  requiere_persona: 'Este problema lo resuelve un asesor (el cliente no puede hacerlo solo).',
  error_bot: 'El bot tuvo un error. Revisar los registros del servidor.',
}

const NOMBRES_DE_DATOS: Record<string, string> = {
  codigo_pantalla: 'código de pantalla',
  foto: 'foto',
  ciudad: 'ciudad',
  usuario_plataforma: 'usuario de la plataforma',
}

export function armarResumen(caso: Caso, articulo: Articulo | null, motivo: Motivo): string {
  const lineas = ['🤖 Resumen del bot', `Motivo: ${MOTIVOS[motivo]}`]
  if (caso.datos.problema) lineas.push(`Lo que escribió el cliente: "${caso.datos.problema}"`)
  if (articulo) {
    lineas.push(`Artículo: ${articulo.codigo} — ${articulo.titulo}`)
    const total = articulo.pasos.length
    const hechos = caso.pasoActual === null ? 0 : articulo.pasos.filter((p) => p.orden <= caso.pasoActual!).length
    if (total > 0) {
      lineas.push(hechos > 0 ? `Pasos probados: ${hechos} de ${total}.` : `Pasos probados: ninguno (el artículo tiene ${total}).`)
    }
  }
  // Los datos se piden todos en un mensaje: la respuesta va tal como la escribió el cliente.
  const pedidos = (caso.datos.pedir ?? []).map((dato) => NOMBRES_DE_DATOS[dato] ?? dato.replaceAll('_', ' ')).join(', ')
  if (pedidos) {
    lineas.push(
      caso.datos.respuesta_datos
        ? `Datos pedidos (${pedidos}): ${caso.datos.respuesta_datos}`
        : `Datos pedidos, sin respuesta: ${pedidos}.`,
    )
  }
  return lineas.join('\n')
}
