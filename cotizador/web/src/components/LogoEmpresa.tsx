import type { Empresa } from '@cotizador/nucleo/domain/tipos'

interface Props {
  empresa: Empresa
  /** Alto en px. Los logos son horizontales: el ancho se ajusta solo (con `anchoMaximo` como tope). */
  tamano?: number
  anchoMaximo?: number
}

/** Muestra el logo de la empresa o, si aún no hay archivo, un espacio reservado con sus iniciales. */
export function LogoEmpresa({ empresa, tamano = 88, anchoMaximo }: Props) {
  if (empresa.logo) {
    return (
      <img
        className="logo-empresa"
        src={empresa.logo}
        alt={`Logo de ${empresa.nombreComercial}`}
        style={{ height: tamano, maxWidth: anchoMaximo }}
      />
    )
  }

  const iniciales = empresa.nombreComercial
    .replace(/[^A-Z]/g, '')
    .slice(0, 2) || empresa.nombreComercial.slice(0, 2).toUpperCase()

  return (
    <div
      className="logo-empresa logo-empresa--vacio"
      style={{ width: tamano, height: tamano, borderColor: empresa.color, color: empresa.color }}
      role="img"
      aria-label={`Espacio para el logo de ${empresa.nombreComercial}`}
    >
      <span className="logo-empresa__iniciales">{iniciales}</span>
      <span className="logo-empresa__texto">Logo</span>
    </div>
  )
}
