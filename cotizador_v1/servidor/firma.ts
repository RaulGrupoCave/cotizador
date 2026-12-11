import { createHmac, timingSafeEqual } from 'node:crypto'

/** Antigüedad máxima aceptada de un webhook (evita que se reenvíe uno viejo capturado). */
const MAXIMO_SEGUNDOS = 5 * 60

/** Firma que envía Chatwoot: "sha256=" + HMAC-SHA256(secreto, "{timestamp}.{cuerpo}"). */
export function calcularFirma(secreto: string, timestamp: string, cuerpo: string): string {
  return 'sha256=' + createHmac('sha256', secreto).update(`${timestamp}.${cuerpo}`).digest('hex')
}

/** Compara dos textos en tiempo constante (para claves en la URL). */
export function mismoTexto(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/**
 * Verifica X-Chatwoot-Signature y X-Chatwoot-Timestamp contra el cuerpo crudo.
 * Comparación en tiempo constante; rechaza timestamps de más de 5 minutos.
 */
export function firmaValida(
  secreto: string,
  cuerpo: string,
  firma: string | undefined,
  timestamp: string | undefined,
  ahoraSegundos = Math.floor(Date.now() / 1000),
): boolean {
  if (!firma || !timestamp || !/^\d+$/.test(timestamp)) return false
  if (Math.abs(ahoraSegundos - Number(timestamp)) > MAXIMO_SEGUNDOS) return false
  const esperada = Buffer.from(calcularFirma(secreto, timestamp, cuerpo))
  const recibida = Buffer.from(firma)
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida)
}
