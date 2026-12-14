// Tipos de dominio del cotizador. Los montos siempre en centavos (enteros).
import type { LineaCalculada, TotalesHoja } from './calculos'

export type IdEmpresa = 'duocell' | 'duoprint' | 'positronics' | 'techled'

export interface Empresa {
  id: IdEmpresa
  nombreComercial: string
  /** Descripción corta que se muestra debajo del nombre en la selección. */
  descripcion: string
  razonSocial: string
  ruc: string
  direccion: string
  telefono: string
  /** Correo general de la empresa. En el PDF se muestra el del asesor; este solo si el asesor no tiene. */
  correo: string
  /** Sitio web, sin "https://" (ej. "www.duocell.com.ec"). Vacío = no se muestra. */
  web: string
  /** Ruta dentro de /public (ej. "/logos/duoprint.png"), PNG sin fondo. Vacío = mostrar espacio reservado. */
  logo?: string
  /** Color principal de la marca (hex). */
  color: string
  /** Prefijo para la numeración de cotizaciones (ej. "DP"). */
  prefijoNumeracion: string
  diasValidez: number
  notasPorDefecto: string[]
}

export interface Producto {
  codigo: string
  nombre: string
  unidad: string
  /** Precio normal de lista, sin IVA. */
  precioCentavos: number
  gravaIva: boolean
}

export interface Cliente {
  nombre: string
  direccion: string
  /** Cédula (10 dígitos) o RUC (13 dígitos). */
  identificacion: string
  telefono?: string
  correo?: string
}

/** Asesor/ejecutivo que hace la cotización. Sus datos salen en el encabezado y en el pie del PDF. */
export interface Ejecutivo {
  nombre: string
  correo: string
  /** Opcional: si está vacío se muestra el teléfono de la empresa. */
  telefono: string
}

export interface ItemCotizacion {
  producto: Producto
  cantidad: number
  /** Descripción de este producto en la cotización (medidas, color, detalles). Opcional; sale debajo del nombre. */
  descripcion?: string
}

export interface Cotizacion {
  numero: string
  fecha: string // ISO
  empresaId: IdEmpresa
  cliente: Cliente
  items: ItemCotizacion[]
  /**
   * Cliente especial: valor total (sin IVA) que se le va a cobrar por toda la cotización.
   * No se ingresa un % de descuento; el descuento es la diferencia con el precio normal.
   */
  precioEspecialCentavos?: number
  ivaPorcentaje: number
  notas: string[]
}

/** Cotización ya generada: datos congelados y calculados, listos para la vista final y el PDF. */
export interface CotizacionLista {
  numero: string
  /** Momento en que se generó: sale en la franja del pie y ordena el historial. */
  fecha: Date
  /** "Fecha de emisión" de la hoja. En la web se puede cambiar; si no, es la misma `fecha`. */
  fechaEmision: Date
  empresa: Empresa
  cliente: Cliente
  lineas: LineaCalculada[]
  totales: TotalesHoja
  ivaPorcentaje: number
  ejecutivo: Ejecutivo
  formaPago: string
  /** Observación general de la cotización (tiempo de entrega, condiciones del trabajo…). Vacía = no se muestra. */
  observacion: string
  /** Términos y condiciones que escribe el vendedor. Vacío = no se muestra. */
  terminos: string
  /** Por defecto, fecha de emisión + días de validez de la empresa. */
  validaHasta: Date
}
