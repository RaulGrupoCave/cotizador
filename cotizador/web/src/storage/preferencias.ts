import { esIdEmpresa } from '@cotizador/nucleo/config/empresas'
import type { Ejecutivo, IdEmpresa } from '@cotizador/nucleo/domain/tipos'

const CLAVE_ULTIMA_EMPRESA = 'cotizador.ultimaEmpresa'
const CLAVE_ASESOR = 'cotizador.asesor'

// localStorage puede fallar (modo privado, almacenamiento bloqueado): nunca romper la app por eso.

export function leerUltimaEmpresa(): IdEmpresa | null {
  try {
    const valor = localStorage.getItem(CLAVE_ULTIMA_EMPRESA)
    return esIdEmpresa(valor) ? valor : null
  } catch {
    return null
  }
}

export function guardarUltimaEmpresa(id: IdEmpresa): void {
  try {
    localStorage.setItem(CLAVE_ULTIMA_EMPRESA, id)
  } catch {
    // sin persistencia: no pasa nada
  }
}

/** Datos del asesor que usa este dispositivo: se recuerdan para no escribirlos en cada cotización. */
export function leerAsesor(): Ejecutivo {
  const vacio: Ejecutivo = { nombre: '', correo: '', telefono: '' }
  try {
    const guardado: unknown = JSON.parse(localStorage.getItem(CLAVE_ASESOR) ?? 'null')
    if (!guardado || typeof guardado !== 'object') return vacio
    const datos = guardado as Record<string, unknown>
    const texto = (v: unknown) => (typeof v === 'string' ? v : '')
    return { nombre: texto(datos.nombre), correo: texto(datos.correo), telefono: texto(datos.telefono) }
  } catch {
    return vacio
  }
}

export function guardarAsesor(asesor: Ejecutivo): void {
  try {
    localStorage.setItem(CLAVE_ASESOR, JSON.stringify(asesor))
  } catch {
    // sin persistencia: no pasa nada
  }
}
