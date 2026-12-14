// Condiciones comerciales de las cotizaciones (app web y bot).

/** Formas de pago que se pueden escoger, en el orden en que se muestran. Además se puede escribir otra. */
export const FORMAS_PAGO = [
  'Contado',
  '30% anticipo, 70% contra entrega',
  '50% anticipo, 50% contra entrega',
  'Crédito 30 días',
  'Crédito 60 días',
  'Crédito 90 días',
  'Transferencia bancaria',
]

/** Última opción de la lista: la persona escribe la forma de pago. */
export const FORMA_PAGO_OTRA = 'Otra (escribir)'

/** Forma de pago marcada al empezar en la app web. */
export const FORMA_PAGO_POR_DEFECTO = FORMAS_PAGO[0]

/** Largo máximo de una forma de pago escrita a mano. */
export const LARGO_MAXIMO_FORMA_PAGO = 80
