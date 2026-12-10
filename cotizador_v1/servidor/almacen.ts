import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { AsesorBot, Borrador } from './conversacion'

// Persistencia del servidor en SQLite (servidor/datos/cotizador.db): mensajes ya procesados,
// borradores por conversación, numeración por empresa, historial mínimo (sin datos del cliente)
// y los datos del asesor de cada contacto (nombre y correo, para no pedirlos en cada cotización).

/** Un borrador vence a las 24 h sin actividad (coincide con la ventana de servicio de WhatsApp). */
export const VIGENCIA_BORRADOR_MS = 24 * 60 * 60 * 1000
const VIGENCIA_PROCESADOS_MS = 7 * 24 * 60 * 60 * 1000

export interface RegistroCotizacion {
  numero: string
  fecha: Date
  empresaId: string
  subtotalCentavos: number
  descuentoCentavos: number
  ivaCentavos: number
  totalCentavos: number
  conversacionId: number
}

export interface Almacen {
  /** Marca el mensaje ("cw:123", "wa:wamid…") como procesado. Devuelve false si ya lo estaba (el canal reintentó). */
  marcarProcesado(mensajeId: string): boolean
  leerBorrador(conversacionId: number): Borrador | null
  guardarBorrador(conversacionId: number, borrador: Borrador): void
  borrarBorrador(conversacionId: number): void
  /** Reserva el siguiente consecutivo de la empresa (atómico). */
  siguienteConsecutivo(empresaId: string): number
  registrarCotizacion(registro: RegistroCotizacion): void
  /** Datos del asesor guardados para un contacto ("cw:12", "wa:5939…"). */
  leerAsesor(contacto: string): AsesorBot | null
  guardarAsesor(contacto: string, asesor: AsesorBot): void
  cerrar(): void
}

/** `archivo` = ':memory:' para pruebas. */
export function abrirAlmacen(carpetaOArchivo: string, ahora: () => number = Date.now): Almacen {
  let archivo = carpetaOArchivo
  if (archivo !== ':memory:') {
    mkdirSync(carpetaOArchivo, { recursive: true })
    archivo = join(carpetaOArchivo, 'cotizador.db')
  }
  const db = new DatabaseSync(archivo)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS mensajes_procesados (id TEXT PRIMARY KEY, fecha INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS borradores (conversacion INTEGER PRIMARY KEY, datos TEXT NOT NULL, actualizado INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS numeracion (empresa TEXT PRIMARY KEY, ultimo INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cotizaciones (
      numero TEXT PRIMARY KEY, fecha TEXT NOT NULL, empresa TEXT NOT NULL,
      subtotal INTEGER NOT NULL, descuento INTEGER NOT NULL, iva INTEGER NOT NULL, total INTEGER NOT NULL,
      conversacion INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS asesores (contacto TEXT PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT NOT NULL, actualizado INTEGER NOT NULL);
  `)

  const insertarProcesado = db.prepare('INSERT OR IGNORE INTO mensajes_procesados (id, fecha) VALUES (?, ?)')
  const limpiarProcesados = db.prepare('DELETE FROM mensajes_procesados WHERE fecha < ?')
  const selectBorrador = db.prepare('SELECT datos, actualizado FROM borradores WHERE conversacion = ?')
  const upsertBorrador = db.prepare(
    'INSERT INTO borradores (conversacion, datos, actualizado) VALUES (?, ?, ?) ' +
      'ON CONFLICT(conversacion) DO UPDATE SET datos = excluded.datos, actualizado = excluded.actualizado',
  )
  const deleteBorrador = db.prepare('DELETE FROM borradores WHERE conversacion = ?')
  const incrementar = db.prepare(
    'INSERT INTO numeracion (empresa, ultimo) VALUES (?, 1) ' +
      'ON CONFLICT(empresa) DO UPDATE SET ultimo = ultimo + 1 RETURNING ultimo',
  )
  const insertarCotizacion = db.prepare(
    'INSERT INTO cotizaciones (numero, fecha, empresa, subtotal, descuento, iva, total, conversacion) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )

  const selectAsesor = db.prepare('SELECT nombre, correo FROM asesores WHERE contacto = ?')
  const upsertAsesor = db.prepare(
    'INSERT INTO asesores (contacto, nombre, correo, actualizado) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(contacto) DO UPDATE SET nombre = excluded.nombre, correo = excluded.correo, actualizado = excluded.actualizado',
  )

  return {
    marcarProcesado(mensajeId) {
      const t = ahora()
      limpiarProcesados.run(t - VIGENCIA_PROCESADOS_MS)
      return insertarProcesado.run(mensajeId, t).changes > 0
    },

    leerBorrador(conversacionId) {
      const fila = selectBorrador.get(conversacionId) as { datos: string; actualizado: number } | undefined
      if (!fila) return null
      if (ahora() - fila.actualizado > VIGENCIA_BORRADOR_MS) {
        deleteBorrador.run(conversacionId)
        return null
      }
      return JSON.parse(fila.datos) as Borrador
    },

    guardarBorrador(conversacionId, borrador) {
      upsertBorrador.run(conversacionId, JSON.stringify(borrador), ahora())
    },

    borrarBorrador(conversacionId) {
      deleteBorrador.run(conversacionId)
    },

    siguienteConsecutivo(empresaId) {
      // Una sola sentencia INSERT … RETURNING: atómica aunque lleguen dos pedidos a la vez.
      const fila = incrementar.get(empresaId) as { ultimo: number }
      return fila.ultimo
    },

    registrarCotizacion(r) {
      insertarCotizacion.run(
        r.numero,
        r.fecha.toISOString(),
        r.empresaId,
        r.subtotalCentavos,
        r.descuentoCentavos,
        r.ivaCentavos,
        r.totalCentavos,
        r.conversacionId,
      )
    },

    leerAsesor(contacto) {
      const fila = selectAsesor.get(contacto) as { nombre: string; correo: string } | undefined
      return fila ? { nombre: fila.nombre, correo: fila.correo } : null
    },

    guardarAsesor(contacto, asesor) {
      upsertAsesor.run(contacto, asesor.nombre, asesor.correo, ahora())
    },

    cerrar: () => db.close(),
  }
}
