import { LogoEmpresa } from '../../components/LogoEmpresa'
import type { Ejecutivo, Empresa } from '@cotizador/nucleo/domain/tipos'
import type { ErroresDatosCotizacion } from '@cotizador/nucleo/domain/validaciones'
import { DatosAsesor } from '../asesor/DatosAsesor'

interface Props {
  empresa: Empresa
  ejecutivo: Ejecutivo
  errores: ErroresDatosCotizacion
  mostrarTodos: boolean
  onCambiarEmpresa: () => void
  onCambioEjecutivo: (ejecutivo: Ejecutivo) => void
}

/** Card 1: quién emite la cotización (la empresa escogida y el asesor de este dispositivo). */
export function CardEmpresa({ empresa, ejecutivo, errores, mostrarTodos, onCambiarEmpresa, onCambioEjecutivo }: Props) {
  return (
    <section className="card" aria-labelledby="titulo-empresa">
      <h2 id="titulo-empresa" className="card__titulo">
        <span className="card__numero">1</span> Empresa
      </h2>

      <div className="card-empresa">
        <LogoEmpresa empresa={empresa} tamano={44} anchoMaximo={200} />
        <div className="card-empresa__datos">
          <strong>{empresa.razonSocial || empresa.nombreComercial}</strong>
          {empresa.ruc && <span>RUC: {empresa.ruc}</span>}
        </div>
        <button type="button" className="boton boton--secundario" onClick={onCambiarEmpresa}>
          Cambiar empresa
        </button>
      </div>

      <DatosAsesor ejecutivo={ejecutivo} errores={errores} mostrarTodos={mostrarTodos} onCambio={onCambioEjecutivo} />
    </section>
  )
}
