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
import { CardCliente } from '../cliente/CardCliente'
import { CardEmpresa } from '../empresa/CardEmpresa'
import { CardProductos } from '../items/CardProductos'
import {
  construirItems,
  parsearPrecioEspecial,
  type EntradaProducto,
  type EntradasProductos,
} from '../items/entradas'
import { nuevoIdCotizacion, registrarEnHistorial } from '../../storage/historial'
import { siguienteNumero } from '../../storage/numeracion'
import { CardDetalle } from './CardDetalle'
import { CardObservaciones } from './CardObservaciones'
import { CardPrevisualizacion } from './CardPrevisualizacion'
import { resolverFechas, type FechasEscritas } from '@cotizador/nucleo/domain/fechas'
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
  /** Fechas cambiadas por el vendedor; las que no toca se calculan solas (hoy, y los días de validez). */
  const [fechasEscritas, setFechasEscritas] = useState<FechasEscritas>({})
  const [observacion, setObservacion] = useState('')
  const [terminos, setTerminos] = useState('')
  const [intentoGenerar, setIntentoGenerar] = useState(false)
  const [fecha, setFecha] = useState(() => new Date())
  /** Número asignado al generar; se conserva si se vuelve a editar y generar. */
  const [numero, setNumero] = useState<string | null>(null)
  /** Identificador en el historial; también se conserva al editar, para que no salga repetida. */
  const [idHistorial] = useState(nuevoIdCotizacion)
  /** Cotización generada: cuando existe, solo se muestra la vista final con los botones de envío. */
  const [generada, setGenerada] = useState<CotizacionLista | null>(null)

  const erroresCliente = validarCliente(cliente)
  const erroresDatos = validarDatosCotizacion(ejecutivo, formaPago)
  const fechas = resolverFechas(fechasEscritas, fecha, empresa.diasValidez)
  const { items, errores: erroresItems } = construirItems(productos, entradas)
  const subtotalNormal = calcularCotizacion(items, IVA_PORCENTAJE).totales.subtotalCentavos
  const precioEspecial = parsearPrecioEspecial(precioEspecialTexto, subtotalNormal)
  const { lineas, totales } = calcularCotizacion(items, IVA_PORCENTAJE, precioEspecial.centavos)

  const sinProductos = Object.keys(entradas).length === 0
  /** Todo menos las fechas, que se revisan con la hora en que se genera. */
  const datosValidos =
    Object.keys(erroresCliente).length === 0 &&
    Object.keys(erroresDatos).length === 0 &&
    !sinProductos &&
    Object.keys(erroresItems).length === 0 &&
    !precioEspecial.error
  const esValida = datosValidos && Object.keys(fechas.errores).length === 0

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
    terminos,
  }
  const vistaPrevia = armarCotizacion({
    ...datos,
    numero: numero ?? '',
    fecha,
    fechaEmision: fechas.emision,
    validaHasta: fechas.validaHasta,
  })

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
    // La pantalla pudo quedar abierta desde ayer: "hoy" es el momento de generar.
    const ahora = new Date()
    const fechasFinales = resolverFechas(fechasEscritas, ahora, empresa.diasValidez)
    setFecha(ahora)
    if (!datosValidos || Object.keys(fechasFinales.errores).length > 0) {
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
    const lista = armarCotizacion({
      ...datos,
      numero: numeroAsignado,
      fecha: ahora,
      fechaEmision: fechasFinales.emision,
      validaHasta: fechasFinales.validaHasta,
    })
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
        {/* Mientras se edita, la empresa se ve en el card 1. */}
        {generada && <LogoEmpresa empresa={empresa} tamano={empresa.logo ? 30 : 40} anchoMaximo={140} />}
        <div className="barra__textos">
          {generada && !empresa.logo && <span className="barra__empresa">{empresa.nombreComercial}</span>}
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
          <CardEmpresa
            empresa={empresa}
            ejecutivo={ejecutivo}
            errores={erroresDatos}
            mostrarTodos={intentoGenerar}
            onCambiarEmpresa={onCambiarEmpresa}
            onCambioEjecutivo={setEjecutivo}
          />

          <CardCliente
            cliente={cliente}
            errores={erroresCliente}
            mostrarTodos={intentoGenerar}
            onCambio={cambiarCliente}
          />

          <CardDetalle
            fechas={fechas}
            diasValidez={empresa.diasValidez}
            formaPago={formaPago}
            errorFormaPago={erroresDatos.formaPago}
            mostrarTodos={intentoGenerar}
            onCambioFechas={(cambio) => setFechasEscritas((actual) => ({ ...actual, ...cambio }))}
            onCambioFormaPago={setFormaPago}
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

          <CardObservaciones
            observacion={observacion}
            terminos={terminos}
            onCambioObservacion={setObservacion}
            onCambioTerminos={setTerminos}
          />

          <CardPrevisualizacion cotizacion={vistaPrevia} mensajeError={mensajeError} onGenerar={generar} />
        </>
      )}
    </div>
  )
}
