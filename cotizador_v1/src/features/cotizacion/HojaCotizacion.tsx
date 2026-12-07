import { LogoEmpresa } from '../../components/LogoEmpresa'
import { porcentajeDescuento, type LineaCalculada, type Totales } from '../../domain/calculos'
import { formatearDolares } from '../../domain/dinero'
import { formatearCantidad, formatearFecha } from '../../domain/formato'
import type { Cliente, Empresa } from '../../domain/tipos'

interface Props {
  empresa: Empresa
  cliente: Cliente
  lineas: LineaCalculada[]
  totales: Totales
  ivaPorcentaje: number
  fecha: Date
  /** Solo existe cuando la cotización ya se generó. */
  numero?: string
}

/** La "hoja" de la cotización tal como saldrá en el PDF, con los datos de la empresa escogida. */
export function HojaCotizacion({ empresa, cliente, lineas, totales, ivaPorcentaje, fecha, numero }: Props) {
  const datosEmpresa = [
    empresa.ruc && `RUC ${empresa.ruc}`,
    empresa.direccion,
    empresa.telefono && `Tel. ${empresa.telefono}`,
    empresa.correo,
  ].filter(Boolean)
  const porcentaje = porcentajeDescuento(totales)

  return (
    <article className="hoja" style={{ borderTopColor: empresa.color }}>
      <header className="hoja__encabezado">
        <LogoEmpresa empresa={empresa} tamano={52} />
        <div className="hoja__empresa">
          <strong>{empresa.razonSocial || empresa.nombreComercial}</strong>
          {datosEmpresa.map((dato) => (
            <span key={dato as string}>{dato}</span>
          ))}
        </div>
      </header>

      <div className="hoja__titulo">
        <strong style={{ color: empresa.color }}>COTIZACIÓN</strong>
        {numero && <span className="hoja__numero">N.º {numero}</span>}
        <span>{formatearFecha(fecha)}</span>
        <span>Válida por {empresa.diasValidez} días</span>
      </div>

      <dl className="hoja__cliente">
        <div>
          <dt>Cliente</dt>
          <dd>{cliente.nombre.trim() || '—'}</dd>
        </div>
        <div>
          <dt>RUC / Cédula</dt>
          <dd>{cliente.identificacion || '—'}</dd>
        </div>
        <div>
          <dt>Dirección</dt>
          <dd>{cliente.direccion.trim() || '—'}</dd>
        </div>
      </dl>

      {lineas.length === 0 ? (
        <p className="hoja__vacia">Aún no se han agregado productos.</p>
      ) : (
        <table className="hoja__tabla">
          <thead>
            <tr>
              <th className="num">Cant.</th>
              <th>Descripción</th>
              <th className="num">P. unit.</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => (
              <tr key={l.item.producto.codigo}>
                <td className="num">{formatearCantidad(l.item.cantidad)}</td>
                <td>
                  {l.item.producto.nombre}
                  <span className="hoja__unidad"> ({l.item.producto.unidad})</span>
                </td>
                <td className="num">{formatearDolares(l.precioUnitarioCentavos)}</td>
                <td className="num">{formatearDolares(l.subtotalCentavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <dl className="hoja__totales">
        <div>
          <dt>Subtotal</dt>
          <dd>{formatearDolares(totales.subtotalCentavos)}</dd>
        </div>
        <div className={totales.descuentoCentavos > 0 ? 'hoja__descuento' : undefined}>
          <dt>Descuento{porcentaje > 0 && ` (${porcentaje.toLocaleString('es-EC')} %)`}</dt>
          <dd>
            {totales.descuentoCentavos > 0 ? '−' : ''}
            {formatearDolares(totales.descuentoCentavos)}
          </dd>
        </div>
        <div>
          <dt>IVA {ivaPorcentaje} %</dt>
          <dd>{formatearDolares(totales.ivaCentavos)}</dd>
        </div>
        <div className="hoja__total">
          <dt>Total</dt>
          <dd>{formatearDolares(totales.totalCentavos)}</dd>
        </div>
      </dl>

      {numero && empresa.notasPorDefecto.length > 0 && (
        <ul className="hoja__notas">
          {empresa.notasPorDefecto.map((nota) => (
            <li key={nota}>{nota}</li>
          ))}
        </ul>
      )}
    </article>
  )
}
