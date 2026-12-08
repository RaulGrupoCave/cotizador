import { leerConfig } from './config'

// Apunta el webhook de UN número de WhatsApp a este servidor (override por número), sin tocar
// el webhook de la app ni los demás números (ej. el que usa Chatwoot).
// Meta verifica la URL al guardarla: el servidor y el túnel tienen que estar corriendo.
// Uso: pnpm bot:conectar-meta https://<url-publica>

const urlPublica = process.argv[2]?.replace(/\/+$/, '')
if (!urlPublica?.startsWith('https://')) {
  console.error('Uso: pnpm bot:conectar-meta https://<url-publica-del-servidor>')
  process.exit(1)
}

const { whatsapp } = leerConfig()
if (!whatsapp) {
  console.error('Falta configurar WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET y WHATSAPP_VERIFY_TOKEN en servidor/.env')
  process.exit(1)
}

const base = `https://graph.facebook.com/${whatsapp.versionApi}/${whatsapp.numeroId}`
const cabeceras = { Authorization: `Bearer ${whatsapp.token}`, 'Content-Type': 'application/json' }

async function llamar(metodo: 'GET' | 'POST', url: string, cuerpo?: object) {
  const respuesta = await fetch(url, { method: metodo, headers: cabeceras, body: cuerpo && JSON.stringify(cuerpo) })
  const datos = (await respuesta.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string; code?: number } }
  if (!respuesta.ok) throw new Error(`Meta respondió ${respuesta.status} (código ${datos.error?.code ?? '?'}): ${datos.error?.message ?? 'sin detalle'}`)
  return datos
}

const callback = `${urlPublica}/webhooks/whatsapp`
await llamar('POST', base, {
  webhook_configuration: { override_callback_uri: callback, verify_token: whatsapp.tokenVerificacion },
})
const numero = await llamar('GET', `${base}?fields=display_phone_number,verified_name,webhook_configuration`)
console.log(`Webhook conectado para ${String(numero.display_phone_number)} (${String(numero.verified_name)}):`)
console.log(JSON.stringify(numero.webhook_configuration, null, 2))
