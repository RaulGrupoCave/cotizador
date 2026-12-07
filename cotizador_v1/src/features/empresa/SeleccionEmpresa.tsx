import type { CSSProperties } from 'react'
import { EMPRESAS } from '../../config/empresas'
import type { IdEmpresa } from '../../domain/tipos'
import { LogoEmpresa } from '../../components/LogoEmpresa'

interface Props {
  ultimaEmpresa: IdEmpresa | null
  onSeleccionar: (id: IdEmpresa) => void
}

export function SeleccionEmpresa({ ultimaEmpresa, onSeleccionar }: Props) {
  return (
    <section className="seleccion-empresa">
      <header className="seleccion-empresa__encabezado">
        <h1>Nueva cotización</h1>
        <p>¿Qué empresa va a emitir la cotización?</p>
      </header>

      <div className="seleccion-empresa__tarjetas">
        {EMPRESAS.map((empresa) => (
          <button
            key={empresa.id}
            type="button"
            className="tarjeta-empresa"
            style={{ '--color-empresa': empresa.color } as CSSProperties}
            onClick={() => onSeleccionar(empresa.id)}
          >
            {ultimaEmpresa === empresa.id && <span className="tarjeta-empresa__ultima">Última usada</span>}
            <LogoEmpresa empresa={empresa} tamano={72} />
            <span className="tarjeta-empresa__textos">
              <span className="tarjeta-empresa__nombre">{empresa.nombreComercial}</span>
              <span className="tarjeta-empresa__descripcion">{empresa.descripcion}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
