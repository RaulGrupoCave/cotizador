import type { Empresa, IdEmpresa } from '../domain/tipos'

// Catálogo de empresas que emiten cotizaciones.
// Los campos marcados "POR CONFIRMAR" son datos de ejemplo hasta recibir los reales (ver MEMORY.md).
// Para poner el logo: copiar el archivo a /public/logos/ y llenar `logo`, ej. '/logos/duoprint.png'.

export const EMPRESAS: Empresa[] = [
  {
    id: 'duoprint',
    nombreComercial: 'DuoPrint',
    descripcion: 'Impresión y artes gráficas', // POR CONFIRMAR
    razonSocial: 'DuoPrint', // POR CONFIRMAR
    ruc: '', // POR CONFIRMAR
    direccion: '', // POR CONFIRMAR
    telefono: '', // POR CONFIRMAR
    correo: '', // POR CONFIRMAR
    logo: '',
    color: '#0ea5e9', // POR CONFIRMAR
    prefijoNumeracion: 'DP',
    diasValidez: 15, // POR CONFIRMAR
    notasPorDefecto: [], // POR CONFIRMAR
  },
  {
    id: 'techled',
    nombreComercial: 'TechLed',
    descripcion: 'Iluminación y pantallas LED', // POR CONFIRMAR
    razonSocial: 'TechLed', // POR CONFIRMAR
    ruc: '', // POR CONFIRMAR
    direccion: '', // POR CONFIRMAR
    telefono: '', // POR CONFIRMAR
    correo: '', // POR CONFIRMAR
    logo: '',
    color: '#f59e0b', // POR CONFIRMAR
    prefijoNumeracion: 'TL',
    diasValidez: 15, // POR CONFIRMAR
    notasPorDefecto: [], // POR CONFIRMAR
  },
]

export function buscarEmpresa(id: string | null | undefined): Empresa | undefined {
  return EMPRESAS.find((e) => e.id === id)
}

export function esIdEmpresa(id: string | null | undefined): id is IdEmpresa {
  return buscarEmpresa(id) !== undefined
}
