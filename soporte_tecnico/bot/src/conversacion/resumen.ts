// Nota privada para el asesor cuando el bot le pasa la conversación. Función pura.

import type { Articulo, Caso, MensajeGuardado, Motivo, Paso } from './tipos.ts'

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

function lineaDeMensaje({ texto, adjuntos }: MensajeGuardado): string {
  const partes = [texto && `"${texto}"`, adjuntos && `(envió ${adjuntos === 1 ? 'un archivo' : `${adjuntos} archivos`})`]
  return `• ${partes.filter(Boolean).join(' ')}`
}

// La primera frase del paso alcanza para que el asesor sepa de qué se trata.
function lineaDePaso(caso: Caso, { orden, instruccion }: Paso): string {
  const enviado = caso.pasoActual !== null && orden <= caso.pasoActual
  const pedido = enviado ? 'el bot se lo pidió' : 'no se le pidió'
  const estado = caso.datos.hechos?.includes(orden) ? 'el cliente dice que ya lo revisó' : pedido
  return `• ${instruccion.split(/[.:](?:\s|$)/)[0]} → ${estado}`
}

export function armarResumen(caso: Caso, articulo: Articulo | null, motivo: Motivo): string {
  const lineas = ['🤖 Resumen del bot', `Motivo: ${MOTIVOS[motivo]}`]
  if (caso.datos.molesto) lineas.push('⚠️ El cliente parece molesto o tiene urgencia.')
  if (articulo) {
    lineas.push(`Artículo: ${articulo.codigo} — ${articulo.titulo}`)
    if (articulo.pasos.length > 0) {
      lineas.push('Revisiones del artículo:', ...articulo.pasos.map((paso) => lineaDePaso(caso, paso)))
    }
  }
  const mensajes = caso.datos.mensajes ?? []
  if (mensajes.length > 0) lineas.push('Lo que dijo el cliente:', ...mensajes.map(lineaDeMensaje))
  const pedidos = (caso.datos.pedir ?? []).map((dato) => NOMBRES_DE_DATOS[dato] ?? dato.replaceAll('_', ' ')).join(', ')
  if (pedidos) lineas.push(`Se le pidió: ${pedidos}. Si responde, llega a esta conversación.`)
  return lineas.join('\n')
}
