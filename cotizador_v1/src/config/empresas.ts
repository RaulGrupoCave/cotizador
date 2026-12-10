import type { Empresa, IdEmpresa } from '../domain/tipos'

// Catálogo de empresas que emiten cotizaciones (app web y bot de WhatsApp), en el orden en que se muestran.
// La razón social sale del sistema de cotizaciones del grupo (automatix.com.ec).
// Los campos marcados "POR CONFIRMAR" son datos de ejemplo hasta recibir los reales (ver MEMORY.md).
// Para poner el logo: copiar el archivo a /public/logos/ y llenar `logo`, ej. '/logos/duoprint.png'.
// La lista de productos de cada empresa está en src/config/precios/listas/lista_producto_<id>.csv.

export const EMPRESAS: Empresa[] = [
  {
    id: 'duocell',
    nombreComercial: 'Duocell',
    descripcion: '', // POR CONFIRMAR
    razonSocial: 'Duocell S.A.',
    ruc: '', // POR CONFIRMAR
    direccion: '', // POR CONFIRMAR
    telefono: '', // POR CONFIRMAR
    correo: '', // POR CONFIRMAR
    logo: '',
    color: '#2563eb', // POR CONFIRMAR
    prefijoNumeracion: 'DC', // POR CONFIRMAR
    diasValidez: 15, // POR CONFIRMAR
    notasPorDefecto: [], // POR CONFIRMAR
  },
  {
    id: 'duoprint',
    nombreComercial: 'DuoPrint',
    descripcion: 'Impresión y artes gráficas', // POR CONFIRMAR
    razonSocial: 'Duoprint-G S.A.',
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
    id: 'positronics',
    nombreComercial: 'Positronics',
    descripcion: '', // POR CONFIRMAR
    razonSocial: 'Positronics S.A.',
    ruc: '', // POR CONFIRMAR
    direccion: '', // POR CONFIRMAR
    telefono: '', // POR CONFIRMAR
    correo: '', // POR CONFIRMAR
    logo: '',
    color: '#16a34a', // POR CONFIRMAR
    prefijoNumeracion: 'PS', // POR CONFIRMAR
    diasValidez: 15, // POR CONFIRMAR
    notasPorDefecto: [], // POR CONFIRMAR
  },
  {
    id: 'techled',
    nombreComercial: 'TechLed',
    descripcion: 'Iluminación y pantallas LED', // POR CONFIRMAR
    razonSocial: 'Tech Led S.A.',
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
