import { useId } from 'react'
import { porcentajeDescuento, type LineaCalculada, type Totales } from '@cotizador/nucleo/domain/calculos'
import { CampoTexto } from '../../components/CampoTexto'
import { LARGO_MAXIMO_DESCRIPCION_PRODUCTO, LARGO_MAXIMO_OBSERVACION } from '@cotizador/nucleo/domain/cotizacion'
import { formatearDolares, formatearNumero } from '@cotizador/nucleo/domain/dinero'
import type { Producto } from '@cotizador/nucleo/domain/tipos'
import { BuscadorProductos } from './BuscadorProductos'
import type { EntradaProducto, EntradasProductos, ErroresEntrada } from './entradas'

interface Props {
  productos: Producto[]
  entradas: EntradasProductos
  errores: Record<string, ErroresEntrada>
  lineas: LineaCalculada[]
  totales: Totales
  /** Mensaje cuando se intenta generar sin productos. */
  errorGeneral?: string
  precioEspecial: string
  errorPrecioEspecial?: string
  /** Observación general de la cotización (no es la descripción de cada producto). */
  observacion: string
  onCambio: (codigo: string, entrada: EntradaProducto | null) => void
  onCambioPrecioEspecial: (texto: string) => void
  onCambioObservacion: (observacion: string) => void
}

function sumarCantidad(texto: string, delta: number): number {
  const actual = Number(texto.replace(',', '.'))
  const base = Number.isFinite(actual) ? actual : 0
  return Math.max(0, Math.floor(base) + delta)
}

export function CardProductos({
  productos,
  entradas,
  errores,
  lineas,
  totales,
  errorGeneral,
  precioEspecial,
  errorPrecioEspecial,
  observacion,
  onCambio,
  onCambioPrecioEspecial,
  onCambioObservacion,
}: Props) {
  const idEspecial = useId()
  const porCodigo = new Map(productos.map((p) => [p.codigo, p]))
  const lineaPorCodigo = new Map(lineas.map((l) => [l.item.producto.codigo, l]))
  const codigosAgregados = Object.keys(entradas).filter((c) => porCodigo.has(c))
  const hayDescuento = totales.descuentoCentavos > 0
  const porcentaje = porcentajeDescuento(totales)

  function agregar(producto: Producto) {
    const entrada = entradas[producto.codigo]
    // Si ya estaba, sumar uno.
    onCambio(producto.codigo, entrada ? { ...entrada, cantidad: String(sumarCantidad(entrada.cantidad, 1)) } : { cantidad: '1' })
  }

  return (
    <section className="card" aria-labelledby="titulo-productos">
      <h2 id="titulo-productos" className="card__titulo">
        <span className="card__numero">2</span> Productos
      </h2>

      <BuscadorProductos
        productos={productos}
        agregados={new Set(codigosAgregados)}
        invalido={Boolean(errorGeneral)}
        onSeleccionar={agregar}
      />
      {errorGeneral && <p className="campo__error">{errorGeneral}</p>}

      {codigosAgregados.length === 0 ? (
        <p className="productos__vacio">Aún no hay productos. Toca el buscador para ver la lista.</p>
      ) : (
        <ul className="productos" aria-label="Productos agregados">
          {codigosAgregados.map((codigo) => {
            const producto = porCodigo.get(codigo) as Producto
            const entrada = entradas[codigo]
            const error = errores[codigo]
            const linea = lineaPorCodigo.get(codigo)

            const cambiarCantidad = (delta: number) => {
              const nueva = sumarCantidad(entrada.cantidad, delta)
              onCambio(codigo, nueva === 0 ? null : { ...entrada, cantidad: String(nueva) })
            }

            return (
              <li key={codigo} className="producto producto--seleccionado">
                <div className="producto__fila">
                  <div className="producto__info">
                    <span className="producto__nombre">{producto.nombre}</span>
                    <span className="producto__precio">
                      {formatearDolares(producto.precioCentavos)} <span className="producto__unidad">/ {producto.unidad}</span>
                    </span>
                  </div>

                  <div className="cantidad" role="group" aria-label={`Cantidad de ${producto.nombre}`}>
                    <button type="button" className="cantidad__boton" onClick={() => cambiarCantidad(-1)} aria-label="Quitar uno">
                      −
                    </button>
                    <input
                      className="cantidad__input"
                      value={entrada.cantidad}
                      inputMode="decimal"
                      aria-label="Cantidad"
                      aria-invalid={error?.cantidad ? true : undefined}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => onCambio(codigo, { ...entrada, cantidad: e.target.value })}
                    />
                    <button type="button" className="cantidad__boton" onClick={() => cambiarCantidad(1)} aria-label="Agregar uno">
                      +
                    </button>
                  </div>
                </div>

                {error?.cantidad && <span className="campo__error">{error.cantidad}</span>}

                <textarea
                  className="campo__input campo__input--texto producto__descripcion"
                  value={entrada.descripcion ?? ''}
                  placeholder="Descripción (opcional): medidas, color, detalles…"
                  aria-label={`Descripción de ${producto.nombre} (opcional)`}
                  maxLength={LARGO_MAXIMO_DESCRIPCION_PRODUCTO}
                  rows={1}
                  autoCapitalize="sentences"
                  onChange={(e) => onCambio(codigo, { ...entrada, descripcion: e.target.value })}
                />

                <div className="producto__pie">
                  {linea && (
                    <span className="producto__subtotal">
                      Subtotal: <strong>{formatearDolares(linea.subtotalCentavos)}</strong>
                    </span>
                  )}
                  <button type="button" className="producto__quitar" onClick={() => onCambio(codigo, null)}>
                    Quitar
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {codigosAgregados.length > 0 && (
        <div className="resumen-precios">
          <div className="resumen-precios__fila">
            <span>Precio normal</span>
            <strong className={hayDescuento ? 'tachado' : undefined}>{formatearDolares(totales.subtotalCentavos)}</strong>
          </div>

          <div className="resumen-precios__especial">
            <label htmlFor={idEspecial}>
              Precio especial a cobrar <span className="opcional">(opcional)</span>
            </label>
            <span className="input-dinero">
              <span aria-hidden="true">$</span>
              <input
                id={idEspecial}
                className="campo__input"
                value={precioEspecial}
                placeholder={formatearNumero(totales.subtotalCentavos)}
                inputMode="decimal"
                aria-invalid={errorPrecioEspecial ? true : undefined}
                onChange={(e) => onCambioPrecioEspecial(e.target.value)}
              />
            </span>
            {errorPrecioEspecial ? (
              <span className="campo__error">{errorPrecioEspecial}</span>
            ) : (
              <span className="campo__ayuda">Para clientes especiales: el valor total que se le va a cobrar.</span>
            )}
          </div>

          {hayDescuento && (
            <div className="resumen-precios__fila resumen-precios__descuento">
              <span>Descuento al cliente</span>
              <strong>
                {formatearDolares(totales.descuentoCentavos)}
                <span className="porcentaje"> ({porcentaje.toLocaleString('es-EC')} %)</span>
              </strong>
            </div>
          )}
          <p className="resumen-precios__nota">Valores sin IVA</p>
        </div>
      )}

      <CampoTexto
        etiqueta="Observación (opcional)"
        valor={observacion}
        onCambio={onCambioObservacion}
        ayuda="Tiempo de entrega, condiciones u otra observación general. Sale en el PDF debajo de los totales."
        maxLength={LARGO_MAXIMO_OBSERVACION}
        rows={3}
        autoCapitalize="sentences"
      />
    </section>
  )
}
