import { describe, expect, it } from 'vitest'
import { calcularCotizacion, porcentajeDescuento } from './calculos'
import { formatearDolares, parsearMontoACentavos } from './dinero'
import type { Producto } from './tipos'

const lona: Producto = { codigo: 'A', nombre: 'Lona', unidad: 'm²', precioCentavos: 1200, gravaIva: true }
const panel: Producto = { codigo: 'B', nombre: 'Panel', unidad: 'u', precioCentavos: 3500, gravaIva: true }
const exento: Producto = { codigo: 'C', nombre: 'Exento', unidad: 'u', precioCentavos: 1000, gravaIva: false }

describe('calcularCotizacion', () => {
  it('sin precio especial: subtotal + IVA, descuento 0', () => {
    const { totales } = calcularCotizacion(
      [
        { producto: lona, cantidad: 2.5 },
        { producto: panel, cantidad: 2 },
      ],
      15,
    )
    // 2.5 × 12 = 30; 2 × 35 = 70 → 100; IVA 15
    expect(totales.subtotalCentavos).toBe(10000)
    expect(totales.descuentoCentavos).toBe(0)
    expect(totales.ivaCentavos).toBe(1500)
    expect(totales.totalCentavos).toBe(11500)
  })

  it('precio especial sobre el total: el descuento se aplica antes del IVA', () => {
    const { totales } = calcularCotizacion([{ producto: panel, cantidad: 4 }], 15, 12000)
    // normal 140, especial 120 → descuento 20; IVA sobre 120 = 18
    expect(totales.subtotalCentavos).toBe(14000)
    expect(totales.descuentoCentavos).toBe(2000)
    expect(totales.subtotalConDescuentoCentavos).toBe(12000)
    expect(totales.ivaCentavos).toBe(1800)
    expect(totales.totalCentavos).toBe(13800)
    expect(porcentajeDescuento(totales)).toBe(14.3)
  })

  it('precio especial igual al normal no genera descuento', () => {
    const { totales } = calcularCotizacion([{ producto: panel, cantidad: 1 }], 15, 3500)
    expect(totales.descuentoCentavos).toBe(0)
    expect(porcentajeDescuento(totales)).toBe(0)
  })

  it('productos sin IVA van a base 0 % y el descuento se reparte en proporción', () => {
    const items = [
      { producto: lona, cantidad: 1 }, // 12 con IVA
      { producto: exento, cantidad: 3 }, // 30 sin IVA
    ]
    const sinDescuento = calcularCotizacion(items, 15).totales
    expect(sinDescuento.baseIvaCentavos).toBe(1200)
    expect(sinDescuento.baseCeroCentavos).toBe(3000)
    expect(sinDescuento.ivaCentavos).toBe(180)
    expect(sinDescuento.totalCentavos).toBe(4380)

    // especial 21 (la mitad): base IVA 6, base 0 % 15, IVA 0,90
    const conDescuento = calcularCotizacion(items, 15, 2100).totales
    expect(conDescuento.descuentoCentavos).toBe(2100)
    expect(conDescuento.baseIvaCentavos).toBe(600)
    expect(conDescuento.baseCeroCentavos).toBe(1500)
    expect(conDescuento.ivaCentavos).toBe(90)
    expect(conDescuento.totalCentavos).toBe(2190)
  })
})

describe('dinero', () => {
  it('parsea montos con coma o punto', () => {
    expect(parsearMontoACentavos('12,50')).toBe(1250)
    expect(parsearMontoACentavos('12.5')).toBe(1250)
    expect(parsearMontoACentavos('$1.234,56')).toBe(123456)
    expect(parsearMontoACentavos('1,234.56')).toBe(123456)
    expect(parsearMontoACentavos('30')).toBe(3000)
    expect(parsearMontoACentavos('abc')).toBeNull()
    expect(parsearMontoACentavos('')).toBeNull()
  })

  it('formatea en dólares', () => {
    expect(formatearDolares(123450)).toBe('$1.234,50')
  })
})
