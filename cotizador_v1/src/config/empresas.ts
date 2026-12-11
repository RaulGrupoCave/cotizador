import type { Empresa, IdEmpresa } from '../domain/tipos'

// Catálogo de empresas que emiten cotizaciones (app web y bot de WhatsApp), en el orden en que se muestran.
// La razón social sale del sistema de cotizaciones del grupo (automatix.com.ec).
// Los campos marcados "POR CONFIRMAR" son datos de ejemplo hasta recibir los reales (ver MEMORY.md).
// Logos: PNG sin fondo en /public/logos/<id>.png (recortados al borde del dibujo).
// RUC, dirección, teléfono, web y colores tomados de las cotizaciones del sistema del grupo (2026-12-10).
// El correo de la empresa va vacío: en el PDF se muestra el correo del asesor que cotiza.
// La lista de productos de cada empresa está en src/config/precios/listas/lista_producto_<id>.csv.

export const EMPRESAS: Empresa[] = [
  {
    id: 'duocell',
    nombreComercial: 'Duocell',
    descripcion: '', // POR CONFIRMAR
    razonSocial: 'Duocell S.A.',
    ruc: '0992664673001',
    direccion: 'Av. León Febres Cordero, Millenium Tower Edificio Titanium I Oficina 610',
    telefono: '04 6018410',
    correo: '',
    web: 'www.duocell.com.ec',
    logo: '/logos/duocell.png',
    color: '#e20606',
    prefijoNumeracion: 'DC', // POR CONFIRMAR
    diasValidez: 30,
    notasPorDefecto: [], // POR CONFIRMAR
  },
  {
    id: 'duoprint',
    nombreComercial: 'DuoPrint',
    descripcion: 'Impresión y artes gráficas', // POR CONFIRMAR
    razonSocial: 'Duoprint-G S.A.',
    ruc: '0992670835001',
    direccion: 'Av. León Febres Cordero, Millenium Tower Edificio Titanium I Oficina 610',
    telefono: '04 6018410',
    correo: '',
    web: '',
    logo: '/logos/duoprint.png',
    color: '#d40000',
    prefijoNumeracion: 'DP',
    diasValidez: 30,
    notasPorDefecto: [], // POR CONFIRMAR
  },
  {
    id: 'positronics',
    nombreComercial: 'Positronics',
    descripcion: '', // POR CONFIRMAR
    razonSocial: 'Positronics S.A.',
    ruc: '0993380929001',
    direccion: 'Vía a Daule Km 12 y Bloque F Bodega 29',
    telefono: '', // POR CONFIRMAR
    correo: '',
    web: 'www.positronics.com.ec',
    logo: '/logos/positronics.png',
    color: '#23221e',
    prefijoNumeracion: 'PS', // POR CONFIRMAR
    diasValidez: 30,
    notasPorDefecto: [], // POR CONFIRMAR
  },
  {
    id: 'techled',
    nombreComercial: 'TechLed',
    descripcion: 'Iluminación y pantallas LED', // POR CONFIRMAR
    razonSocial: 'Tech Led S.A.',
    ruc: '0993119849001',
    direccion: 'Av. León Febres Cordero, Millenium Tower Edificio Titanium I Oficina 610',
    telefono: '04 6018410',
    correo: '',
    web: '',
    logo: '/logos/techled.png',
    color: '#0122d3',
    prefijoNumeracion: 'TL',
    diasValidez: 30,
    notasPorDefecto: [], // POR CONFIRMAR
  },
]

export function buscarEmpresa(id: string | null | undefined): Empresa | undefined {
  return EMPRESAS.find((e) => e.id === id)
}

export function esIdEmpresa(id: string | null | undefined): id is IdEmpresa {
  return buscarEmpresa(id) !== undefined
}
