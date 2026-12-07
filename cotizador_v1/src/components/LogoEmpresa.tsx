import type { Empresa } from '../domain/tipos'

interface Props {
  empresa: Empresa
  tamano?: number
}

/** Muestra el logo de la empresa o, si aún no hay archivo, un espacio reservado con sus iniciales. */
export function LogoEmpresa({ empresa, tamano = 88 }: Props) {
  const estilo = { width: tamano, height: tamano }

  if (empresa.logo) {
    return <img className="logo-empresa" src={empresa.logo} alt={`Logo de ${empresa.nombreComercial}`} style={estilo} />
  }

  const iniciales = empresa.nombreComercial
    .replace(/[^A-Z]/g, '')
    .slice(0, 2) || empresa.nombreComercial.slice(0, 2).toUpperCase()

  return (
    <div
      className="logo-empresa logo-empresa--vacio"
      style={{ ...estilo, borderColor: empresa.color, color: empresa.color }}
      role="img"
      aria-label={`Espacio para el logo de ${empresa.nombreComercial}`}
    >
      <span className="logo-empresa__iniciales">{iniciales}</span>
      <span className="logo-empresa__texto">Logo</span>
    </div>
  )
}
