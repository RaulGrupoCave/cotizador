import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  guardarComo,
  resumirCotizacion,
  type CotizacionGuardada,
  type ProductoGuardado,
  type ResumenCotizacion,
} from '@cotizador/nucleo/domain/historial'
import type { CotizacionLista, IdEmpresa } from '@cotizador/nucleo/domain/tipos'
import type { AsesorBot, Borrador, ComoSeEncontro } from './conversacion'
import type { ConsultaIA } from './ia'

// Persistencia del servidor en SQLite (bot/datos/cotizador.db): mensajes ya procesados,
// borradores por conversación, numeración por empresa, historial de cotizaciones del bot y de la página web (vendedor, cliente,
// productos y totales, tal como salieron en el PDF; no se borra) y los datos del asesor de cada contacto (nombre y correo, para no pedirlos en cada cotización).

/** Un borrador vence a las 24 h sin actividad (coincide con la ventana de servicio de WhatsApp). */
export const VIGENCIA_BORRADOR_MS = 24 * 60 * 60 * 1000
const VIGENCIA_PROCESADOS_MS = 7 * 24 * 60 * 60 * 1000

/** Cotización del historial. En las de la web, `conversacionId` y `contacto` son `null`. */
export interface CotizacionRegistrada extends CotizacionGuardada {
  conversacionId: number | null
  /** Contacto que escribió al bot ("cw:12", "wa:5939…"). */
  contacto: string | null
}

/** Un link de presentación que mandó el bot (historial obligatorio: qué hizo y para quién). */
export interface PresentacionEnviada {
  fecha: number
  conversacionId: number
  /** Contacto que la pidió ("cw:12", "wa:5939…"). */
  contacto: string
  /** Nombre del asesor guardado para ese contacto, si ya lo dio. */
  vendedor: string | null
  presentacionId: number
  titulo: string
  como: ComoSeEncontro
  /** Lo que escribió el asesor. */
  pedido: string
}

export interface Almacen {
  /** Marca el mensaje ("cw:123", "wa:wamid…") como procesado. Devuelve false si ya lo estaba (el canal reintentó). */
  marcarProcesado(mensajeId: string): boolean
  leerBorrador(conversacionId: number): Borrador | null
  guardarBorrador(conversacionId: number, borrador: Borrador): void
  borrarBorrador(conversacionId: number): void
  /** Reserva el siguiente consecutivo de la empresa (atómico). */
  siguienteConsecutivo(empresaId: string): number
  /** Guarda en el historial la cotización enviada, con sus productos (todo o nada). */
  registrarCotizacion(cotizacion: CotizacionLista, origen: { conversacionId: number; contacto: string }): void
  /**
   * Guarda una cotización hecha en la página web. Si ya existía (se editó y se volvió a generar) se agrega
   * como versión nueva: el historial muestra la última y las anteriores quedan en la base.
   */
  registrarCotizacionWeb(cotizacion: CotizacionGuardada): void
  /** Todas las cotizaciones, del bot y de la web, de la más nueva a la más antigua. */
  listarCotizaciones(): ResumenCotizacion[]
  /** `id`: el número en las del bot; el identificador en las de la web. */
  leerCotizacion(id: string): CotizacionRegistrada | null
  /** Datos del asesor guardados para un contacto ("cw:12", "wa:5939…"). */
  leerAsesor(contacto: string): AsesorBot | null
  guardarAsesor(contacto: string, asesor: AsesorBot): void
  /**
   * Guarda qué entendió la IA de un mensaje, para revisar sus errores. La cédula, los teléfonos y los correos van
   * como marcas ("[RUC_1]"); el mensaje original está en Chatwoot (`mensajeId`).
   */
  registrarConsultaIA(consulta: ConsultaIA, origen: { conversacionId: number; mensajeId: string }): void
  /** Guarda el envío de un link de presentación (no se borra). */
  registrarPresentacion(envio: Omit<PresentacionEnviada, 'fecha'>): void
  /** Los envíos de presentaciones, del más nuevo al más antiguo. */
  listarPresentacionesEnviadas(): PresentacionEnviada[]
  cerrar(): void
}

interface FilaCotizacion {
  numero: string
  fecha: string
  empresa: string
  subtotal: number
  descuento: number
  iva: number
  total: number
  conversacion: number
  contacto: string | null
  vendedor_nombre: string | null
  vendedor_correo: string | null
  cliente_nombre: string | null
  cliente_identificacion: string | null
  cliente_direccion: string | null
  cliente_correo: string | null
  observacion: string | null
  vendedor_telefono: string | null
  forma_pago: string | null
  iva_porcentaje: number | null
  valida_hasta: string | null
  cliente_telefono: string | null
  terminos: string | null
  fecha_emision: string | null
}

/** Columnas agregadas a `cotizaciones` el 2026-12-14. Quedan en NULL en las cotizaciones anteriores. */
const COLUMNAS_NUEVAS = [
  'contacto TEXT',
  'vendedor_nombre TEXT',
  'vendedor_correo TEXT',
  'cliente_nombre TEXT',
  'cliente_identificacion TEXT',
  'cliente_direccion TEXT',
  'cliente_correo TEXT',
  'observacion TEXT',
  'vendedor_telefono TEXT',
  'forma_pago TEXT',
  'iva_porcentaje REAL',
  'valida_hasta TEXT',
  'cliente_telefono TEXT',
  'terminos TEXT',
  'fecha_emision TEXT',
]

/** Agrega a una base ya existente las columnas que le falten, sin tocar sus filas. */
function ampliarTabla(db: DatabaseSync, tabla: string, columnas: string[]) {
  const existentes = new Set(db.prepare(`PRAGMA table_info(${tabla})`).all().map((c) => c.name))
  for (const columna of columnas) {
    if (!existentes.has(columna.split(' ')[0])) db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${columna}`)
  }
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
    CREATE TABLE IF NOT EXISTS cotizacion_productos (
      numero TEXT NOT NULL REFERENCES cotizaciones(numero), linea INTEGER NOT NULL,
      codigo TEXT NOT NULL, nombre TEXT NOT NULL, unidad TEXT NOT NULL, cantidad REAL NOT NULL,
      precio_unitario INTEGER NOT NULL, subtotal INTEGER NOT NULL, descripcion TEXT,
      PRIMARY KEY (numero, linea)
    );
    CREATE TABLE IF NOT EXISTS cotizaciones_web (
      id TEXT NOT NULL, version INTEGER NOT NULL, datos TEXT NOT NULL, recibida INTEGER NOT NULL,
      PRIMARY KEY (id, version)
    );
    CREATE TABLE IF NOT EXISTS asesores (contacto TEXT PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT NOT NULL, actualizado INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS consultas_ia (
      id INTEGER PRIMARY KEY, fecha INTEGER NOT NULL, conversacion INTEGER NOT NULL, mensaje TEXT NOT NULL,
      modelo TEXT NOT NULL, paso TEXT NOT NULL, milisegundos INTEGER NOT NULL, lectura TEXT, error TEXT
    );
    CREATE TABLE IF NOT EXISTS presentaciones_enviadas (
      id INTEGER PRIMARY KEY, fecha INTEGER NOT NULL, conversacion INTEGER NOT NULL, contacto TEXT NOT NULL, vendedor TEXT,
      presentacion INTEGER NOT NULL, titulo TEXT NOT NULL, como TEXT NOT NULL, pedido TEXT NOT NULL
    );
  `)
  ampliarTabla(db, 'cotizaciones', COLUMNAS_NUEVAS)
  ampliarTabla(db, 'cotizacion_productos', ['grava_iva INTEGER'])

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
    'INSERT INTO cotizaciones (numero, fecha, empresa, subtotal, descuento, iva, total, conversacion, contacto, ' +
      'vendedor_nombre, vendedor_correo, cliente_nombre, cliente_identificacion, cliente_direccion, cliente_correo, observacion, ' +
      'vendedor_telefono, forma_pago, iva_porcentaje, valida_hasta, cliente_telefono, terminos, fecha_emision) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  const insertarProducto = db.prepare(
    'INSERT INTO cotizacion_productos (numero, linea, codigo, nombre, unidad, cantidad, precio_unitario, subtotal, descripcion, grava_iva) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  const selectCotizacion = db.prepare('SELECT * FROM cotizaciones WHERE numero = ?')
  const selectResumenes = db.prepare(
    'SELECT numero, fecha, empresa, cliente_nombre, cliente_identificacion, vendedor_nombre, total FROM cotizaciones',
  )
  const selectWeb = db.prepare('SELECT version, datos FROM cotizaciones_web WHERE id = ? ORDER BY version DESC LIMIT 1')
  // Con MAX(), SQLite toma `datos` de la misma fila que tiene la versión más alta.
  const selectTodasWeb = db.prepare('SELECT datos, MAX(version) FROM cotizaciones_web GROUP BY id')
  const insertarWeb = db.prepare('INSERT INTO cotizaciones_web (id, version, datos, recibida) VALUES (?, ?, ?, ?)')
  const selectProductos = db.prepare(
    'SELECT codigo, nombre, unidad, cantidad, precio_unitario AS precioUnitarioCentavos, subtotal AS subtotalCentavos, ' +
      'descripcion, grava_iva AS gravaIva ' +
      'FROM cotizacion_productos WHERE numero = ? ORDER BY linea',
  )

  const selectAsesor = db.prepare('SELECT nombre, correo FROM asesores WHERE contacto = ?')
  const upsertAsesor = db.prepare(
    'INSERT INTO asesores (contacto, nombre, correo, actualizado) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(contacto) DO UPDATE SET nombre = excluded.nombre, correo = excluded.correo, actualizado = excluded.actualizado',
  )

  const insertarConsultaIA = db.prepare(
    'INSERT INTO consultas_ia (fecha, conversacion, mensaje, modelo, paso, milisegundos, lectura, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )

  const insertarPresentacion = db.prepare(
    'INSERT INTO presentaciones_enviadas (fecha, conversacion, contacto, vendedor, presentacion, titulo, como, pedido) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  const selectPresentaciones = db.prepare(
    'SELECT fecha, conversacion AS conversacionId, contacto, vendedor, presentacion AS presentacionId, titulo, como, pedido ' +
      'FROM presentaciones_enviadas ORDER BY fecha DESC, id DESC',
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

    registrarCotizacion(cotizacion, { conversacionId, contacto }) {
      const c = guardarComo('bot', cotizacion.numero, cotizacion)
      db.exec('BEGIN IMMEDIATE')
      try {
        insertarCotizacion.run(
          c.numero,
          c.fecha,
          c.empresaId,
          c.subtotalCentavos,
          c.descuentoCentavos,
          c.ivaCentavos,
          c.totalCentavos,
          conversacionId,
          contacto,
          c.vendedor?.nombre ?? null,
          c.vendedor?.correo ?? null,
          c.cliente?.nombre ?? null,
          c.cliente?.identificacion ?? null,
          c.cliente?.direccion ?? null,
          c.cliente?.correo ?? null,
          c.observacion,
          c.vendedor?.telefono ?? null,
          c.formaPago,
          c.ivaPorcentaje,
          c.validaHasta,
          c.cliente?.telefono ?? null,
          c.terminos ?? null,
          c.fechaEmision ?? null,
        )
        for (const [i, p] of c.productos.entries()) {
          insertarProducto.run(
            c.numero,
            i + 1,
            p.codigo,
            p.nombre,
            p.unidad,
            p.cantidad,
            p.precioUnitarioCentavos,
            p.subtotalCentavos,
            p.descripcion,
            p.gravaIva ? 1 : 0,
          )
        }
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },

    registrarCotizacionWeb(c) {
      const datos = JSON.stringify(c)
      const anterior = selectWeb.get(c.id) as { version: number; datos: string } | undefined
      if (anterior?.datos === datos) return // la página reintentó algo que ya había llegado
      insertarWeb.run(c.id, (anterior?.version ?? 0) + 1, datos, ahora())
    },

    listarCotizaciones() {
      const delBot = (selectResumenes.all() as unknown as FilaCotizacion[]).map(
        (f): ResumenCotizacion => ({
          id: f.numero,
          origen: 'bot',
          numero: f.numero,
          fecha: f.fecha,
          empresaId: f.empresa as IdEmpresa,
          cliente: f.cliente_nombre,
          identificacion: f.cliente_identificacion,
          vendedor: f.vendedor_nombre || null,
          totalCentavos: f.total,
        }),
      )
      const deLaWeb = (selectTodasWeb.all() as { datos: string }[]).map((f) =>
        resumirCotizacion(JSON.parse(f.datos) as CotizacionGuardada),
      )
      return [...delBot, ...deLaWeb].sort((a, b) => b.fecha.localeCompare(a.fecha))
    },

    leerCotizacion(id) {
      const f = selectCotizacion.get(id) as unknown as FilaCotizacion | undefined
      if (!f) {
        const web = selectWeb.get(id) as { datos: string } | undefined
        return web ? { ...(JSON.parse(web.datos) as CotizacionGuardada), conversacionId: null, contacto: null } : null
      }
      return {
        id,
        origen: 'bot',
        numero: f.numero,
        fecha: f.fecha,
        fechaEmision: f.fecha_emision,
        validaHasta: f.valida_hasta,
        empresaId: f.empresa as IdEmpresa,
        conversacionId: f.conversacion,
        contacto: f.contacto,
        vendedor:
          f.vendedor_nombre === null
            ? null
            : { nombre: f.vendedor_nombre, correo: f.vendedor_correo ?? '', telefono: f.vendedor_telefono ?? '' },
        cliente:
          f.cliente_nombre === null
            ? null
            : {
                nombre: f.cliente_nombre,
                identificacion: f.cliente_identificacion ?? '',
                direccion: f.cliente_direccion ?? '',
                telefono: f.cliente_telefono,
                correo: f.cliente_correo,
              },
        formaPago: f.forma_pago,
        ivaPorcentaje: f.iva_porcentaje,
        observacion: f.observacion,
        terminos: f.terminos,
        productos: selectProductos.all(id).map((p) => ({ ...p, gravaIva: p.gravaIva !== 0 })) as unknown as ProductoGuardado[],
        subtotalCentavos: f.subtotal,
        descuentoCentavos: f.descuento,
        ivaCentavos: f.iva,
        totalCentavos: f.total,
      }
    },

    leerAsesor(contacto) {
      const fila = selectAsesor.get(contacto) as { nombre: string; correo: string } | undefined
      return fila ? { nombre: fila.nombre, correo: fila.correo } : null
    },

    guardarAsesor(contacto, asesor) {
      upsertAsesor.run(contacto, asesor.nombre, asesor.correo, ahora())
    },

    registrarConsultaIA({ modelo, paso, milisegundos, lectura, error }, { conversacionId, mensajeId }) {
      const datos = lectura && JSON.stringify(lectura)
      insertarConsultaIA.run(ahora(), conversacionId, mensajeId, modelo, paso, milisegundos, datos, error ?? null)
    },

    registrarPresentacion({ conversacionId, contacto, vendedor, presentacionId, titulo, como, pedido }) {
      insertarPresentacion.run(ahora(), conversacionId, contacto, vendedor, presentacionId, titulo, como, pedido)
    },

    listarPresentacionesEnviadas() {
      return selectPresentaciones.all() as unknown as PresentacionEnviada[]
    },

    cerrar: () => db.close(),
  }
}
