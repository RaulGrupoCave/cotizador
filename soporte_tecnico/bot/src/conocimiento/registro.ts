// Lo que el bot guarda en Supabase: casos, consultas y mensajes ya procesados.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Caso, DatosCaso, EstadoCaso, Motivo, Registro } from '../conversacion/tipos.ts'
import { datosDe, ErrorDeSupabase } from './respuesta.ts'

interface FilaCaso {
  id: string
  chatwoot_conversation_id: number
  chatwoot_inbox_id: number
  estado: EstadoCaso
  categoria_id: string | null
  articulo_id: string | null
  paso_actual: number | null
  intentos_fallidos: number
  motivo_escalamiento: Motivo | null
  resumen: string | null
  datos: DatosCaso | null
  abierto_en: string
  escalado_en: string | null
  cerrado_en: string | null
}

const COLUMNAS_CASO =
  'id, chatwoot_conversation_id, chatwoot_inbox_id, estado, categoria_id, articulo_id, paso_actual, intentos_fallidos, motivo_escalamiento, resumen, datos, abierto_en, escalado_en, cerrado_en'

function casoDe(fila: FilaCaso): Caso {
  return {
    id: fila.id,
    conversacionId: Number(fila.chatwoot_conversation_id),
    inboxId: Number(fila.chatwoot_inbox_id),
    estado: fila.estado,
    categoriaId: fila.categoria_id,
    articuloId: fila.articulo_id,
    pasoActual: fila.paso_actual,
    intentosFallidos: fila.intentos_fallidos,
    motivo: fila.motivo_escalamiento,
    resumen: fila.resumen,
    datos: fila.datos ?? {},
    abiertoEn: fila.abierto_en,
    escaladoEn: fila.escalado_en,
    cerradoEn: fila.cerrado_en,
  }
}

export function crearRegistro(supabase: SupabaseClient): Registro {
  const soporte = supabase.schema('soporte')

  return {
    async marcarProcesado(mensajeId) {
      const { error } = await soporte.from('mensajes_procesados').insert({ chatwoot_message_id: mensajeId })
      if (error?.code === '23505') return false // ya estaba
      datosDe({ data: null, error }, 'marcar el mensaje como procesado')
      return true
    },

    async casoAbierto(conversacionId) {
      const fila = datosDe<FilaCaso | null>(
        await soporte
          .from('casos')
          .select(COLUMNAS_CASO)
          .eq('chatwoot_conversation_id', conversacionId)
          .in('estado', ['bot', 'escalado'])
          .maybeSingle(),
        'leer el caso',
      )
      return fila ? casoDe(fila) : null
    },

    async crearCaso(conversacionId, inboxId) {
      const fila = datosDe<FilaCaso>(
        await soporte
          .from('casos')
          .insert({ chatwoot_conversation_id: conversacionId, chatwoot_inbox_id: inboxId })
          .select(COLUMNAS_CASO)
          .single(),
        'crear el caso',
      )
      return casoDe(fila)
    },

    async guardarCaso(caso) {
      datosDe(
        await soporte
          .from('casos')
          .update({
            estado: caso.estado,
            categoria_id: caso.categoriaId,
            articulo_id: caso.articuloId,
            paso_actual: caso.pasoActual,
            intentos_fallidos: caso.intentosFallidos,
            motivo_escalamiento: caso.motivo,
            resumen: caso.resumen,
            datos: caso.datos,
            escalado_en: caso.escaladoEn,
            cerrado_en: caso.cerradoEn,
          })
          .eq('id', caso.id),
        'guardar el caso',
      )
    },

    async registrarConsulta(consulta) {
      const fila = datosDe<{ id: string }>(
        await soporte
          .from('consultas')
          .insert({
            caso_id: consulta.casoId,
            chatwoot_message_id: consulta.mensajeId,
            texto: consulta.texto,
            candidatos: consulta.candidatos.map((c) => ({ codigo: c.codigo, titulo: c.titulo, puntaje: c.puntaje })),
            articulo_id: consulta.articuloId,
            resultado: consulta.resultado,
            motor: consulta.motor,
            ms: consulta.ms,
          })
          .select('id')
          .single(),
        'registrar la consulta',
      )
      return fila.id
    },

    async actualizarConsulta(id, cambios) {
      const columnas: Record<string, unknown> = {}
      if (cambios.articuloId !== undefined) columnas.articulo_id = cambios.articuloId
      if (cambios.util !== undefined) columnas.util = cambios.util
      if (Object.keys(columnas).length === 0) return
      datosDe(await soporte.from('consultas').update(columnas).eq('id', id), 'actualizar la consulta')
    },
  }
}

// Borra los mensajes procesados de más de 30 días (ya no se van a reenviar).
export async function limpiarMensajesProcesados(supabase: SupabaseClient, dias = 30): Promise<void> {
  const limite = new Date(Date.now() - dias * 86_400_000).toISOString()
  const { error } = await supabase.schema('soporte').from('mensajes_procesados').delete().lt('recibido_en', limite)
  if (error) throw new ErrorDeSupabase(`No se pudieron borrar los mensajes procesados viejos: ${error.message}`)
}
