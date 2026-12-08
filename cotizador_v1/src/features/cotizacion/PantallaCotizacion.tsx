import { useState, type CSSProperties } from 'react'
import { LogoEmpresa } from '../../components/LogoEmpresa'
import { IVA_PORCENTAJE } from '../../config/impuestos'
import { obtenerProductos } from '../../config/precios'
import { calcularCotizacion } from '../../domain/calculos'
import { armarCotizacion } from '../../domain/cotizacion'
import type { Cliente, CotizacionLista, Empresa } from '../../domain/tipos'
import { validarCliente } from '../../domain/validaciones'
import { CardCliente } from '../cliente/CardCliente'
import { CardProductos } from '../items/CardProductos'
import {
  construirItems,
  parsearPrecioEspecial,
  type EntradaProducto,
  type EntradasProductos,
} from '../items/entradas'
import { siguienteNumero } from '../../storage/numeracion'
import { CardPrevisualizacion } from './CardPrevisualizacion'
import { VistaCotizacionGenerada } from './VistaCotizacionGenerada'

interface Props {
  empresa: Empresa
  onCambiarEmpresa: () => void
  onNuevaCotizacion: () => void
}

const CLIENTE_VACIO: Cliente = { nombre: '', direccion: '', identificacion: '' }

export function PantallaCotizacion({ empresa, onCambiarEmpresa, onNuevaCotizacion }: Props) {
  const productos = obtenerProductos(empresa.id)

  const [cliente, setCliente] = useState<Cliente>(CLIENTE_VACIO)
  const [entradas, setEntradas] = useState<EntradasProductos>({})
  const [precioEspecialTexto, setPrecioEspecialTexto] = useState('')
  const [intentoGenerar, setIntentoGenerar] = useState(false)
  const [fecha] = useState(() => new Date())
  /** Número asignado al generar; se conserva si se vuelve a editar y generar. */
  const [numero, setNumero] = useState<string | null>(null)
  /** Cotización generada: cuando existe, solo se muestra la vista final con los botones de envío. */
  const [generada, setGenerada] = useState<CotizacionLista | null>(null)

  const erroresCliente = validarCliente(cliente)
  const { items, errores: erroresItems } = construirItems(productos, entradas)
  const subtotalNormal = calcularCotizacion(items, IVA_PORCENTAJE).totales.subtotalCentavos
  const precioEspecial = parsearPrecioEspecial(precioEspecialTexto, subtotalNormal)
  const { lineas, totales } = calcularCotizacion(items, IVA_PORCENTAJE, precioEspecial.centavos)

  const sinProductos = Object.keys(entradas).length === 0
  const esValida =
    Object.keys(erroresCliente).length === 0 &&
    !sinProductos &&
    Object.keys(erroresItems).length === 0 &&
    !precioEspecial.error

  function cambiarCliente(nuevo: Cliente) {
    setCliente(nuevo)
  }

  function cambiarProducto(codigo: string, entrada: EntradaProducto | null) {
    setEntradas((actual) => {
      const copia = { ...actual }
      if (entrada) copia[codigo] = entrada
      else delete copia[codigo]
      return copia
    })
  }

  function generar() {
    setIntentoGenerar(true)
    if (!esValida) {
      // Llevar al usuario al primer campo con error (después de que se pinten los errores).
      requestAnimationFrame(() => {
        const primero = document.querySelector<HTMLElement>('[aria-invalid="true"]')
        primero?.focus()
        primero?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
      return
    }
    const numeroAsignado = numero ?? siguienteNumero(empresa)
    setNumero(numeroAsignado)
    setGenerada(
      armarCotizacion({
        numero: numeroAsignado,
        fecha: new Date(),
        empresa,
        cliente,
        items,
        ivaPorcentaje: IVA_PORCENTAJE,
        precioEspecialCentavos: precioEspecial.centavos,
      }),
    )
    window.scrollTo(0, 0)
  }

  function editar() {
    setGenerada(null)
    window.scrollTo(0, 0)
  }

  const mensajeError = intentoGenerar && !esValida ? 'Revisa los datos marcados en rojo antes de generar.' : undefined

  return (
    <div className="pantalla-cotizacion" style={{ '--color-empresa': empresa.color } as CSSProperties}>
      <header className="barra">
        <button
          type="button"
          className="barra__volver"
          onClick={generada ? editar : onCambiarEmpresa}
          aria-label={generada ? 'Volver a editar la cotización' : 'Cambiar empresa'}
        >
          ←
        </button>
        <LogoEmpresa empresa={empresa} tamano={40} />
        <div className="barra__textos">
          <span className="barra__empresa">{empresa.nombreComercial}</span>
          <span className="barra__subtitulo">{generada ? `Cotización ${generada.numero}` : 'Nueva cotización'}</span>
        </div>
      </header>

      {generada ? (
        <VistaCotizacionGenerada cotizacion={generada} onEditar={editar} onNueva={onNuevaCotizacion} />
      ) : (
        <>
          <CardCliente
            cliente={cliente}
            errores={erroresCliente}
            mostrarTodos={intentoGenerar}
            onCambio={cambiarCliente}
          />

          <CardProductos
            productos={productos}
            entradas={entradas}
            errores={erroresItems}
            lineas={lineas}
            totales={totales}
            errorGeneral={intentoGenerar && sinProductos ? 'Agrega al menos un producto' : undefined}
            precioEspecial={precioEspecialTexto}
            errorPrecioEspecial={precioEspecial.error}
            onCambio={cambiarProducto}
            onCambioPrecioEspecial={setPrecioEspecialTexto}
          />

          <CardPrevisualizacion
            empresa={empresa}
            cliente={cliente}
            lineas={lineas}
            totales={totales}
            ivaPorcentaje={IVA_PORCENTAJE}
            fecha={fecha}
            numero={numero ?? undefined}
            mensajeError={mensajeError}
            onGenerar={generar}
          />
        </>
      )}
    </div>
  )
}
