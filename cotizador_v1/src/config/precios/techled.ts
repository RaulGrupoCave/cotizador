import type { Producto } from '../../domain/tipos'

// POR CONFIRMAR: lista de ejemplo hasta recibir la lista de precios real de TechLed.
// Precios en centavos y sin IVA (45000 = $450,00).
export const PRODUCTOS_TECHLED: Producto[] = [
  { codigo: 'TL-001', nombre: 'Pantalla LED exterior P10', unidad: 'm²', precioCentavos: 45000, gravaIva: true },
  { codigo: 'TL-002', nombre: 'Letrero luminoso LED', unidad: 'm²', precioCentavos: 18000, gravaIva: true },
  { codigo: 'TL-003', nombre: 'Panel LED 60 × 60 cm', unidad: 'unidad', precioCentavos: 3500, gravaIva: true },
  { codigo: 'TL-004', nombre: 'Reflector LED 100 W', unidad: 'unidad', precioCentavos: 2800, gravaIva: true },
  { codigo: 'TL-005', nombre: 'Tira LED 5 m', unidad: 'rollo', precioCentavos: 1200, gravaIva: true },
]
