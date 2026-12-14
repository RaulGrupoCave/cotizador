import { useState, type CSSProperties } from 'react'
import { LogoEmpresa } from '../../components/LogoEmpresa'
import { FORMA_PAGO_POR_DEFECTO } from '@cotizador/nucleo/config/condiciones'
import { IVA_PORCENTAJE } from '@cotizador/nucleo/config/impuestos'
import { obtenerProductos } from '../../config/precios'
import { calcularCotizacion } from '@cotizador/nucleo/domain/calculos'
import { armarCotizacion } from '@cotizador/nucleo/domain/cotizacion'
import { guardarComo } from '@cotizador/nucleo/domain/historial'
import type { Cliente, CotizacionLista, Ejecutivo, Empresa } from '@cotizador/nucleo/domain/tipos'
import { validarCliente, validarDatosCotizacion } from '@cotizador/nucleo/domain/validaciones'
import { guardarAsesor, leerAsesor } from '../../storage/preferencias'
import { CardAsesor } from '../asesor/CardAsesor'
import { CardCliente } from '../cliente/CardCliente'
import { CardProductos } from '../items/CardProductos'
import {
  construirItems,
  parsearPrecioEspecial,
  type EntradaProducto,
  type EntradasProductos,
} from '../items/entradas'
import { nuevoIdCotizacion, registrarEnHistorial } from '../../storage/historial'
import { siguienteNumero } from '../../storage/numeracion'
import { CardPrevisualizacion } from './CardPrevisualizacion'
import { VistaCotizacionGenerada } from './VistaCotizacionGenerada'

interface Props {
  empresa: Empresa
  onCambiarEmpresa: () => void
  onNuevaCotizacion: () => void
  onAbrirHistorial: () => void
}

const CLIENTE_VACIO: Cliente = { nombre: '', direccion: '', identificacion: '' }

export function PantallaCotizacion({ empresa, onCambiarEmpresa, onNuevaCotizacion, onAbrirHistorial }: Props) {
  const productos = obtenerProductos(empresa.id)

  const [cliente, setCliente] = useState<Cliente>(CLIENTE_VACIO)
  const [entradas, setEntradas] = useState<EntradasProductos>({})
  const [precioEspecialTexto, setPrecioEspecialTexto] = useState('')
  /** Asesor de este dispositivo: se recuerda entre cotizaciones. */
  const [ejecutivo, setEjecutivo] = useState<Ejecutivo>(leerAsesor)
  const [formaPago, setFormaPago] = useState(FORMA_PAGO_POR_DEFECTO)
  const [observacion, setObservacion] = useState('')
  const [intentoGenerar, setIntentoGenerar] = useState(false)
  const [fecha] = useState(() => new Date())
  /** Número asignado al generar; se conserva si se vuelve a editar y generar. */
  const [numero, setNumero] = useState<string | null>(null)
  /** Identificador en el historial; también se conserva al editar, para que no salga repetida. */
  const [idHistorial] = useState(nuevoIdCotizacion)
  /** Cotización generada: cuando existe, solo se muestra la vista final con los botones de envío. */
  const [generada, setGenerada] = useState<CotizacionLista | null>(null)

  const erroresCliente = validarCliente(cliente)
  const erroresDatos = validarDatosCotizacion(ejecutivo, formaPago)
  const { items, errores: erroresItems } = construirItems(productos, entradas)
  const subtotalNormal = calcularCotizacion(items, IVA_PORCENTAJE).totales.subtotalCentavos
  const precioEspecial = parsearPrecioEspecial(precioEspecialTexto, subtotalNormal)
  const { lineas, totales } = calcularCotizacion(items, IVA_PORCENTAJE, precioEspecial.centavos)

  const sinProductos = Object.keys(entradas).length === 0
  const esValida =
    Object.keys(erroresCliente).length === 0 &&
    Object.keys(erroresDatos).length === 0 &&
    !sinProductos &&
    Object.keys(erroresItems).length === 0 &&
    !precioEspecial.error

  function cambiarCliente(nuevo: Cliente) {
    setCliente(nuevo)
  }

  /** Lo que se ve en la previsualización y, al generar, en el PDF. */
  const datos = {
    empresa,
    cliente,
    items,
    ivaPorcentaje: IVA_PORCENTAJE,
    precioEspecialCentavos: precioEspecial.centavos,
    ejecutivo,
    formaPago,
    observacion,
  }
  const vistaPrevia = armarCotizacion({ ...datos, numero: numero ?? '', fecha })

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
    guardarAsesor(ejecutivo)
    const lista = armarCotizacion({ ...datos, numero: numeroAsignado, fecha: new Date() })
    setGenerada(lista)
    registrarEnHistorial(guardarComo('web', idHistorial, lista))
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
        <LogoEmpresa empresa={empresa} tamano={empresa.logo ? 30 : 40} anchoMaximo={140} />
        <div className="barra__textos">
          {!empresa.logo && <span className="barra__empresa">{empresa.nombreComercial}</span>}
          <span className="barra__subtitulo">{generada ? `Cotización ${generada.numero}` : 'Nueva cotización'}</span>
        </div>
      </header>

      {generada ? (
        <VistaCotizacionGenerada
          cotizacion={generada}
          idHistorial={idHistorial}
          onEditar={editar}
          onNueva={onNuevaCotizacion}
          onAbrirHistorial={onAbrirHistorial}
        />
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

          <CardAsesor
            ejecutivo={ejecutivo}
            formaPago={formaPago}
            observacion={observacion}
            errores={erroresDatos}
            mostrarTodos={intentoGenerar}
            onCambioEjecutivo={setEjecutivo}
            onCambioFormaPago={setFormaPago}
            onCambioObservacion={setObservacion}
          />

          <CardPrevisualizacion cotizacion={vistaPrevia} mensajeError={mensajeError} onGenerar={generar} />
        </>
      )}
    </div>
  )
}
