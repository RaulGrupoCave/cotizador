import type { Producto } from '../../domain/tipos'

// POR CONFIRMAR: lista de ejemplo hasta recibir la lista de precios real de DuoPrint.
// Precios en centavos y sin IVA (1500 = $15,00).
export const PRODUCTOS_DUOPRINT: Producto[] = [
  { codigo: 'DP-001', nombre: 'Tarjetas de presentación (100 u)', unidad: 'paquete', precioCentavos: 1500, gravaIva: true },
  { codigo: 'DP-002', nombre: 'Volantes A5 full color (1000 u)', unidad: 'millar', precioCentavos: 6000, gravaIva: true },
  { codigo: 'DP-003', nombre: 'Lona impresa', unidad: 'm²', precioCentavos: 1200, gravaIva: true },
  { codigo: 'DP-004', nombre: 'Vinil adhesivo impreso', unidad: 'm²', precioCentavos: 1400, gravaIva: true },
  { codigo: 'DP-005', nombre: 'Roll-up 80 × 200 cm', unidad: 'unidad', precioCentavos: 6500, gravaIva: true },
]
