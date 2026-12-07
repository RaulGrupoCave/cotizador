import { esIdEmpresa } from '../config/empresas'
import type { IdEmpresa } from '../domain/tipos'

const CLAVE_ULTIMA_EMPRESA = 'cotizador.ultimaEmpresa'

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
