import { LogoEmpresa } from '../../components/LogoEmpresa'
import { porcentajeDescuento } from '@cotizador/nucleo/domain/calculos'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import { formatearCantidad } from '@cotizador/nucleo/domain/formato'
import {
  datosCotizacion,
  descripcionProducto,
  lineasAsesor,
  lineasCliente,
  lineasEmpresa,
  textoEmpresaPie,
  textoGenerada,
} from '@cotizador/nucleo/domain/hoja'
import type { CotizacionLista } from '@cotizador/nucleo/domain/tipos'

interface Props {
  /** `numero` vacío mientras se edita: se asigna al generar. */
  cotizacion: CotizacionLista
}

/**
 * La "hoja" de la cotización tal como sale en el PDF (generarPdf.ts), con los datos de la empresa escogida.
 * Si cambias el diseño aquí, cámbialo también en el PDF.
 */
export function HojaCotizacion({ cotizacion }: Props) {
  const { empresa, cliente, ejecutivo, lineas, totales, numero } = cotizacion
  const porcentaje = porcentajeDescuento(totales)

  return (
    <article className="hoja">
      <header className="hoja__encabezado">
        <LogoEmpresa empresa={empresa} tamano={44} />
        <div className="hoja__empresa">
          <strong className="hoja__razon-social">{empresa.razonSocial || empresa.nombreComercial}</strong>
          {lineasEmpresa(empresa, ejecutivo).map((dato) => (
            <span key={dato}>{dato}</span>
          ))}
        </div>
      </header>

      <div className="hoja__franja">
        <strong>COTIZACIÓN</strong>
        {numero && <span className="hoja__numero">{numero}</span>}
      </div>

      <div className="hoja__cuerpo">
        <div className="hoja__datos">
          <div className="hoja__cliente">
            <span className="hoja__etiqueta">Cliente</span>
            <strong>{cliente.nombre || '—'}</strong>
            {lineasCliente(cliente).map((dato) => (
              <span key={dato}>{dato}</span>
            ))}
          </div>
          <dl className="hoja__fechas">
            {datosCotizacion(cotizacion).map(([nombre, valor]) => (
              <div key={nombre}>
                <dt className="hoja__etiqueta">{nombre}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </div>

        {lineas.length === 0 ? (
          <p className="hoja__vacia">Aún no se han agregado productos.</p>
        ) : (
          <div className="hoja__tabla-contenedor">
            <table className="hoja__tabla">
              <thead>
                <tr>
                  <th className="centro">#</th>
                  <th>Descripción</th>
                  <th className="num">Cant.</th>
                  <th className="num">P. unit.</th>
                  <th className="centro hoja__col-desc">Desc.</th>
                  <th className="num">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {lineas.map((l, i) => (
                  <tr key={l.item.producto.codigo}>
                    <td className="centro suave">{i + 1}</td>
                    <td>
                      {descripcionProducto(l.item.producto.nombre, l.item.producto.unidad)}
                      {l.item.descripcion && <span className="hoja__item-descripcion">{l.item.descripcion}</span>}
                    </td>
                    <td className="num">{formatearCantidad(l.item.cantidad)}</td>
                    <td className="num">{formatearDolares(l.precioUnitarioCentavos)}</td>
                    <td className="centro suave hoja__col-desc">-</td>
                    <td className="num fuerte">{formatearDolares(l.subtotalCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <dl className="hoja__totales">
          <div>
            <dt>Subtotal</dt>
            <dd>{formatearDolares(totales.subtotalCentavos)}</dd>
          </div>
          {totales.descuentoCentavos > 0 && (
            <div className="hoja__descuento">
              <dt>Descuento ({porcentaje.toLocaleString('es-EC')} %)</dt>
              <dd>−{formatearDolares(totales.descuentoCentavos)}</dd>
            </div>
          )}
          <div>
            <dt>IVA {cotizacion.ivaPorcentaje}%</dt>
            <dd>{formatearDolares(totales.ivaCentavos)}</dd>
          </div>
          <div className="hoja__total">
            <dt>TOTAL USD</dt>
            <dd>{formatearDolares(totales.totalCentavos)}</dd>
          </div>
        </dl>

        {cotizacion.observacion && (
          <div className="hoja__notas hoja__observacion">
            <span className="hoja__etiqueta">Observaciones</span>
            <p>{cotizacion.observacion}</p>
          </div>
        )}

        {cotizacion.terminos && (
          <div className="hoja__notas hoja__observacion">
            <span className="hoja__etiqueta">Términos y condiciones</span>
            <p>{cotizacion.terminos}</p>
          </div>
        )}

        {empresa.notasPorDefecto.length > 0 && (
          <div className="hoja__notas">
            <span className="hoja__etiqueta">Condiciones</span>
            <ul>
              {empresa.notasPorDefecto.map((nota) => (
                <li key={nota}>{nota}</li>
              ))}
            </ul>
          </div>
        )}

        <footer className="hoja__firmas">
          <div className="hoja__asesor">
            <strong>{ejecutivo.nombre || empresa.razonSocial || empresa.nombreComercial}</strong>
            {lineasAsesor(empresa, ejecutivo).map((dato) => (
              <span key={dato}>{dato}</span>
            ))}
            {empresa.web && <span className="fuerte">{empresa.web}</span>}
          </div>
          <div className="hoja__firma-cliente">
            <strong>{cliente.nombre || '—'}</strong>
            <span className="hoja__etiqueta">Cliente</span>
          </div>
        </footer>
      </div>

      <div className="hoja__pie">
        {numero && <span>{textoGenerada(cotizacion)}</span>}
        <span>{textoEmpresaPie(empresa)}</span>
      </div>
    </article>
  )
}
