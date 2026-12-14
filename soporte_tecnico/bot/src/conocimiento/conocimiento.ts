// Lectura de la base de conocimiento en Supabase (esquema "soporte"). Solo artículos publicados.

import type { SupabaseClient } from '@supabase/supabase-js'
import { armarConfiguracion } from '../conversacion/configuracion.ts'
import type { Articulo, ArticuloCompleto, Candidato, Configuracion, Conocimiento, Nivel } from '../conversacion/tipos.ts'
import { datosDe } from './respuesta.ts'

// La configuración y la lista de artículos se releen cada minuto: un cambio en Supabase llega
// sin reiniciar el bot.
const VIGENCIA_MS = 60_000

const COLUMNAS_ARTICULO =
  'id, codigo, titulo, categoria_id, respuesta_corta, nivel, datos_a_pedir, categorias(ambito), articulo_pasos(orden, instruccion, verificacion)'

interface FilaCompleta extends FilaArticulo {
  problema: string
  cuando_aplica: string | null
}

interface FilaArticulo {
  id: string
  codigo: string
  titulo: string
  categoria_id: string
  respuesta_corta: string | null
  nivel: Nivel
  datos_a_pedir: string[]
  categorias: { ambito: string } | null
  articulo_pasos: { orden: number; instruccion: string; verificacion: string | null }[]
}

function articuloDe(fila: FilaArticulo): Articulo {
  return {
    id: fila.id,
    codigo: fila.codigo,
    titulo: fila.titulo,
    categoriaId: fila.categoria_id,
    ambito: fila.categorias?.ambito ?? 'general',
    respuestaCorta: fila.respuesta_corta,
    nivel: fila.nivel,
    datosAPedir: fila.datos_a_pedir,
    pasos: [...fila.articulo_pasos].sort((a, b) => a.orden - b.orden),
  }
}

export function crearConocimiento(supabase: SupabaseClient): Conocimiento {
  const soporte = supabase.schema('soporte')
  let configuracion: { valor: Configuracion; leidaEn: number } | null = null
  let publicados: { valor: ArticuloCompleto[]; leidosEn: number } | null = null

  return {
    async articulo(id) {
      const fila = datosDe<FilaArticulo | null>(
        await soporte
          .from('articulos')
          .select(COLUMNAS_ARTICULO)
          .eq('id', id)
          .eq('estado', 'publicado')
          .maybeSingle(),
        'leer el artículo',
      )
      return fila ? articuloDe(fila) : null
    },

    // Todos, con su descripción, para que la IA reconozca el problema.
    async articulosPublicados() {
      if (publicados && Date.now() - publicados.leidosEn < VIGENCIA_MS) return publicados.valor
      const filas = datosDe<FilaCompleta[]>(
        await soporte
          .from('articulos')
          .select(`${COLUMNAS_ARTICULO}, problema, cuando_aplica`)
          .eq('estado', 'publicado')
          .order('codigo')
          .overrideTypes<FilaCompleta[], { merge: false }>(),
        'leer los artículos publicados',
      )
      const valor = filas.map((f) => ({ ...articuloDe(f), problema: f.problema, cuandoAplica: f.cuando_aplica }))
      publicados = { valor, leidosEn: Date.now() }
      return valor
    },

    async buscar(texto) {
      const filas = datosDe<{ articulo_id: string; codigo: string; titulo: string; puntaje: number }[]>(
        await soporte.rpc('buscar_articulos', { p_texto: texto, p_limite: 5 }),
        'buscar artículos',
      )
      return filas.map(
        (f): Candidato => ({ articuloId: f.articulo_id, codigo: f.codigo, titulo: f.titulo, puntaje: Number(f.puntaje) }),
      )
    },

    // Categorías activas que tienen al menos un artículo publicado.
    async categoriasMenu() {
      const filas = datosDe<{ id: string; texto_menu: string }[]>(
        await soporte
          .from('categorias')
          .select('id, texto_menu, orden, articulos!inner(id)')
          .eq('activa', true)
          .eq('articulos.estado', 'publicado')
          .order('orden'),
        'leer las categorías',
      )
      return filas.map((f) => ({ id: f.id, textoMenu: f.texto_menu }))
    },

    async articulosDeCategoria(categoriaId) {
      const filas = datosDe<{ id: string; codigo: string; titulo: string }[]>(
        await soporte
          .from('articulos')
          .select('id, codigo, titulo')
          .eq('categoria_id', categoriaId)
          .eq('estado', 'publicado')
          .order('codigo'),
        'leer los artículos de la categoría',
      )
      return filas.map((f) => ({ articuloId: f.id, codigo: f.codigo, titulo: f.titulo, puntaje: 1 }))
    },

    async avisosActivos() {
      const ahora = new Date().toISOString()
      const filas = datosDe<{ mensaje: string; ambito: string; categoria_id: string | null }[]>(
        await soporte
          .from('avisos')
          .select('mensaje, ambito, categoria_id')
          .eq('activo', true)
          .lte('desde', ahora)
          .or(`hasta.is.null,hasta.gt.${ahora}`)
          .order('desde', { ascending: false }),
        'leer los avisos',
      )
      return filas.map((f) => ({ mensaje: f.mensaje, ambito: f.ambito, categoriaId: f.categoria_id }))
    },

    async configuracion() {
      if (configuracion && Date.now() - configuracion.leidaEn < VIGENCIA_MS) return configuracion.valor
      const filas = datosDe<{ clave: string; valor: unknown }[]>(
        await soporte.from('configuracion').select('clave, valor'),
        'leer la configuración',
      )
      configuracion = { valor: armarConfiguracion(filas), leidaEn: Date.now() }
      return configuracion.valor
    },
  }
}
