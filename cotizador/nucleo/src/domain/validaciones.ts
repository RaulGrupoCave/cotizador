import type { Cliente, Ejecutivo } from './tipos'

export const CONSUMIDOR_FINAL = '9999999999999'

function digitos(texto: string): number[] {
  return texto.split('').map(Number)
}

function provinciaValida(texto: string): boolean {
  const provincia = Number(texto.slice(0, 2))
  return (provincia >= 1 && provincia <= 24) || provincia === 30
}

/** Cédula ecuatoriana: 10 dígitos, provincia válida, tercer dígito < 6 y dígito verificador módulo 10. */
export function esCedulaValida(cedula: string): boolean {
  if (!/^\d{10}$/.test(cedula)) return false
  if (!provinciaValida(cedula)) return false
  const d = digitos(cedula)
  if (d[2] >= 6) return false

  let suma = 0
  for (let i = 0; i < 9; i++) {
    let valor = d[i] * (i % 2 === 0 ? 2 : 1)
    if (valor > 9) valor -= 9
    suma += valor
  }
  const verificador = (10 - (suma % 10)) % 10
  return verificador === d[9]
}

/**
 * RUC ecuatoriano (13 dígitos).
 * - Persona natural (3er dígito 0–5): cédula válida + establecimiento distinto de 000.
 * - Sociedad privada (9) y pública (6): se valida estructura y establecimiento.
 *   No se exige el dígito verificador módulo 11 porque el SRI emite RUC de sociedades
 *   que ya no lo cumplen, y no queremos rechazar clientes reales.
 */
export function esRucValido(ruc: string): boolean {
  if (ruc === CONSUMIDOR_FINAL) return true
  if (!/^\d{13}$/.test(ruc)) return false
  if (!provinciaValida(ruc)) return false

  const tercero = Number(ruc[2])
  if (tercero < 6) return esCedulaValida(ruc.slice(0, 10)) && ruc.slice(10) !== '000'
  if (tercero === 9) return ruc.slice(10) !== '000'
  if (tercero === 6) return ruc.slice(9) !== '0000'
  return false
}

/** Devuelve un mensaje de error o null si la cédula/RUC es válido. */
export function validarIdentificacion(texto: string): string | null {
  const valor = texto.trim()
  if (!valor) return 'Ingresa el RUC o la cédula'
  if (!/^\d+$/.test(valor)) return 'Solo números'
  if (valor.length === 10) return esCedulaValida(valor) ? null : 'Cédula no válida'
  if (valor.length === 13) return esRucValido(valor) ? null : 'RUC no válido'
  return 'Debe tener 10 dígitos (cédula) o 13 (RUC)'
}

/** Formato básico de correo: algo@dominio.ext, sin espacios. */
export function esCorreoValido(correo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.trim())
}

/** Teléfono: de 7 a 15 dígitos, con espacios, guiones, paréntesis o "+" al inicio ("04 601-8410", "+593 99 123 4567"). */
export function esTelefonoValido(telefono: string): boolean {
  const valor = telefono.trim()
  return /^\+?[\d\s().-]+$/.test(valor) && /^\d{7,15}$/.test(valor.replace(/\D/g, ''))
}

export type ErroresCliente = Partial<Record<'nombre' | 'direccion' | 'identificacion' | 'telefono' | 'correo', string>>

export function validarCliente(cliente: Cliente): ErroresCliente {
  const errores: ErroresCliente = {}
  if (!cliente.nombre.trim()) errores.nombre = 'Ingresa el nombre del cliente'
  if (!cliente.direccion.trim()) errores.direccion = 'Ingresa la dirección'
  const errorId = validarIdentificacion(cliente.identificacion)
  if (errorId) errores.identificacion = errorId
  // El teléfono y el correo del cliente son opcionales, pero si se escriben deben ser válidos.
  if (cliente.telefono?.trim() && !esTelefonoValido(cliente.telefono)) errores.telefono = 'Teléfono no válido'
  if (cliente.correo?.trim() && !esCorreoValido(cliente.correo)) errores.correo = 'Correo no válido'
  return errores
}

export type ErroresDatosCotizacion = Partial<Record<'nombre' | 'correo' | 'formaPago', string>>

/** Asesor (nombre y correo obligatorios; teléfono opcional) y forma de pago. */
export function validarDatosCotizacion(ejecutivo: Ejecutivo, formaPago: string): ErroresDatosCotizacion {
  const errores: ErroresDatosCotizacion = {}
  if (!ejecutivo.nombre.trim()) errores.nombre = 'Ingresa tu nombre'
  if (!ejecutivo.correo.trim()) errores.correo = 'Ingresa tu correo'
  else if (!esCorreoValido(ejecutivo.correo)) errores.correo = 'Correo no válido'
  if (!formaPago.trim()) errores.formaPago = 'Ingresa la forma de pago'
  return errores
}
