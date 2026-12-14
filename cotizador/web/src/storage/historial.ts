import { useSyncExternalStore } from 'react'
import type { CotizacionGuardada, DetalleCotizacion, ResumenCotizacion } from '@cotizador/nucleo/domain/historial'

// Historial común (bot + web), que vive en el servidor del bot. Cada cotización generada aquí se guarda primero
// como "pendiente" en el dispositivo y se borra de esa lista solo cuando el servidor confirma que la recibió:
// sin conexión o sin clave la app sigue funcionando y la cotización se sube después.

const CLAVE_CLAVE = 'cotizador.claveHistorial'
const CLAVE_PENDIENTES = 'cotizador.historialPendiente'

/** Vacío = mismo dominio que la página (en desarrollo, el proxy de vite.config.ts). */
const SERVIDOR = (import.meta.env.VITE_URL_SERVIDOR ?? '').replace(/\/+$/, '')
const RUTA = `${SERVIDOR}/api/cotizaciones`
const ESPERA_MAXIMA_MS = 15_000

export type ProblemaHistorial = 'sin-clave' | 'clave-incorrecta' | 'desactivado' | 'sin-conexion' | 'no-encontrada' | 'rechazada'

export const TEXTO_PROBLEMA: Record<ProblemaHistorial, string> = {
  'sin-clave': 'Falta escribir la clave del historial en este dispositivo.',
  'clave-incorrecta': 'La clave del historial no es correcta.',
  desactivado: 'El historial está desactivado en el servidor (falta CLAVE_HISTORIAL).',
  'sin-conexion': 'No se pudo conectar con el servidor del historial.',
  'no-encontrada': 'No se encontró esa cotización.',
  rechazada: 'El servidor no aceptó la cotización.',
}

export class ErrorHistorial extends Error {
  readonly problema: ProblemaHistorial
  constructor(problema: ProblemaHistorial) {
    super(TEXTO_PROBLEMA[problema])
    this.problema = problema
  }
}

export function problemaDe(error: unknown): ProblemaHistorial {
  return error instanceof ErrorHistorial ? error.problema : 'sin-conexion'
}

/** Identificador al azar. No se usa crypto.randomUUID porque solo existe en páginas con HTTPS. */
export function nuevoIdCotizacion(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

// ── Guardado en el dispositivo (con respaldo en memoria si localStorage está bloqueado) ──

const memoria = new Map<string, string>()

function leer(clave: string): string | null {
  if (memoria.has(clave)) return memoria.get(clave)!
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

function escribir(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor)
    memoria.delete(clave)
  } catch {
    memoria.set(clave, valor)
  }
}

function leerPendientes(): CotizacionGuardada[] {
  try {
    const datos: unknown = JSON.parse(leer(CLAVE_PENDIENTES) ?? '[]')
    return Array.isArray(datos) ? (datos as CotizacionGuardada[]) : []
  } catch {
    return []
  }
}

// ── Estado que observan las pantallas ──

export interface EstadoHistorial {
  pendientes: CotizacionGuardada[]
  subiendo: boolean
  /** Por qué quedaron pendientes después del último intento. */
  problema: ProblemaHistorial | null
}

let estado: EstadoHistorial = { pendientes: leerPendientes(), subiendo: false, problema: null }
const oyentes = new Set<() => void>()

function actualizar(cambios: Partial<EstadoHistorial>) {
  estado = { ...estado, ...cambios }
  for (const avisar of oyentes) avisar()
}

function guardarPendientes(pendientes: CotizacionGuardada[]) {
  escribir(CLAVE_PENDIENTES, JSON.stringify(pendientes))
  actualizar({ pendientes })
}

function suscribir(avisar: () => void) {
  oyentes.add(avisar)
  return () => {
    oyentes.delete(avisar)
  }
}

export function useEstadoHistorial(): EstadoHistorial {
  return useSyncExternalStore(suscribir, () => estado)
}

// ── Servidor ──

async function pedir(ruta: string, cuerpo?: object): Promise<Record<string, unknown>> {
  const clave = leer(CLAVE_CLAVE)
  if (!clave) throw new ErrorHistorial('sin-clave')
  let respuesta: Response
  let datos: unknown
  try {
    respuesta = await fetch(RUTA + ruta, {
      method: cuerpo ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${clave}`, ...(cuerpo && { 'Content-Type': 'application/json' }) },
      body: cuerpo && JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    })
    datos = await respuesta.json()
  } catch {
    // Sin red, o contestó algo que no es la API (ej. el hosting de la página devolviendo HTML).
    throw new ErrorHistorial('sin-conexion')
  }
  if (respuesta.status === 401) throw new ErrorHistorial('clave-incorrecta')
  if (respuesta.status === 503) throw new ErrorHistorial('desactivado')
  if (respuesta.status === 404) throw new ErrorHistorial('no-encontrada')
  if (respuesta.status === 400 || respuesta.status === 413) throw new ErrorHistorial('rechazada')
  if (!respuesta.ok || typeof datos !== 'object' || datos === null) throw new ErrorHistorial('sin-conexion')
  return datos as Record<string, unknown>
}

export async function listarHistorial(): Promise<ResumenCotizacion[]> {
  const { cotizaciones } = await pedir('')
  if (!Array.isArray(cotizaciones)) throw new ErrorHistorial('sin-conexion')
  return cotizaciones as ResumenCotizacion[]
}

export async function leerDelHistorial(id: string): Promise<DetalleCotizacion> {
  const datos = await pedir(`/${encodeURIComponent(id)}`)
  if (!datos.cotizacion) throw new ErrorHistorial('sin-conexion')
  return datos as unknown as DetalleCotizacion
}

/** Guarda la clave de este dispositivo (vacía = olvidarla). */
export function guardarClaveHistorial(clave: string) {
  // Solo caracteres que pueden ir en una cabecera; con otros, la clave no puede ser la correcta.
  escribir(CLAVE_CLAVE, clave.trim().replace(/[^\x21-\x7e]/g, '?'))
}

let enCurso: Promise<void> | null = null
let otraVuelta = false

/** Sube las cotizaciones pendientes, de una en una. Si ya está subiendo, vuelve a pasar antes de terminar. */
export function subirPendientes(): Promise<void> {
  if (enCurso) otraVuelta = true
  else enCurso = subir().finally(() => (enCurso = null))
  return enCurso
}

async function subir(): Promise<void> {
  actualizar({ subiendo: true, pendientes: leerPendientes() })
  let problema: ProblemaHistorial | null
  do {
    otraVuelta = false
    problema = null
    for (const cotizacion of leerPendientes()) {
      try {
        const { registrada } = await pedir('', cotizacion)
        if (registrada !== cotizacion.id) throw new ErrorHistorial('sin-conexion')
        // Si se editó mientras se subía, la versión nueva sigue pendiente.
        const enviada = JSON.stringify(cotizacion)
        guardarPendientes(leerPendientes().filter((p) => JSON.stringify(p) !== enviada))
      } catch (error) {
        problema = problemaDe(error)
        if (problema !== 'rechazada') break // las demás fallarían igual
      }
    }
  } while (otraVuelta)
  actualizar({ subiendo: false, problema })
}

/** Registra una cotización recién generada (o editada: reemplaza la pendiente anterior) e intenta subirla. */
export function registrarEnHistorial(cotizacion: CotizacionGuardada) {
  guardarPendientes([...leerPendientes().filter((p) => p.id !== cotizacion.id), cotizacion])
  void subirPendientes()
}

/** Al abrir la app y cada vez que vuelve la conexión, sube lo que haya quedado pendiente. */
export function iniciarHistorial() {
  const intentar = () => {
    if (leerPendientes().length > 0) void subirPendientes()
  }
  window.addEventListener('online', intentar)
  intentar()
}
