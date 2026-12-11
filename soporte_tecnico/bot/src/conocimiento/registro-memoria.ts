// Registro en memoria: para el simulador por consola y las pruebas. No guarda nada en Supabase.

import { randomUUID } from 'node:crypto'
import type { Caso, NuevaConsulta, Registro } from '../conversacion/tipos.ts'

export interface ConsultaGuardada extends NuevaConsulta {
  id: string
  util: boolean | null
}

export interface RegistroEnMemoria extends Registro {
  casos: Caso[]
  consultas: ConsultaGuardada[]
}

export function crearRegistroEnMemoria(): RegistroEnMemoria {
  const procesados = new Set<number>()
  const casos: Caso[] = []
  const consultas: ConsultaGuardada[] = []
  const copia = (caso: Caso): Caso => structuredClone(caso)

  return {
    casos,
    consultas,
    async marcarProcesado(mensajeId) {
      if (procesados.has(mensajeId)) return false
      procesados.add(mensajeId)
      return true
    },
    async casoAbierto(conversacionId) {
      const caso = casos.find((c) => c.conversacionId === conversacionId && (c.estado === 'bot' || c.estado === 'escalado'))
      return caso ? copia(caso) : null
    },
    async crearCaso(conversacionId, inboxId) {
      const caso: Caso = {
        id: randomUUID(),
        conversacionId,
        inboxId,
        estado: 'bot',
        categoriaId: null,
        articuloId: null,
        pasoActual: null,
        intentosFallidos: 0,
        motivo: null,
        resumen: null,
        datos: {},
        abiertoEn: new Date().toISOString(),
        escaladoEn: null,
        cerradoEn: null,
      }
      casos.push(caso)
      return copia(caso)
    },
    async guardarCaso(caso) {
      const indice = casos.findIndex((c) => c.id === caso.id)
      if (indice === -1) throw new Error('caso inexistente')
      casos[indice] = copia(caso)
    },
    async registrarConsulta(consulta) {
      const id = randomUUID()
      consultas.push({ ...consulta, id, util: null })
      return id
    },
    async actualizarConsulta(id, cambios) {
      const consulta = consultas.find((c) => c.id === id)
      if (!consulta) return
      if (cambios.articuloId !== undefined) consulta.articuloId = cambios.articuloId
      if (cambios.util !== undefined) consulta.util = cambios.util
    },
  }
}
