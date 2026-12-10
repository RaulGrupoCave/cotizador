# Plan: API en la app de producción (automatix.com.ec) para el bot de WhatsApp

> **EN ESPERA desde el 2026-12-10** (decisión del usuario). Mientras tanto el bot usa listas de productos en CSV (`servidor/listas_productos/lista_producto_<empresa>.csv`), sacadas del sistema, y no guarda nada en él. Ver MEMORY.md.

Plan de trabajo para que el bot de cotizaciones (`servidor/`) use los **productos reales** y **guarde las cotizaciones** en el sistema de cotizaciones que ya usa el grupo (`https://automatix.com.ec/cotizaciones/`). Marcar `[x]` al completar cada paso.

Contexto y hallazgos en [MEMORY.md](MEMORY.md), sección "App de cotizaciones en producción".

## Objetivo

```
Cliente (WhatsApp) ─► Chatwoot ─► Bot ──► API nueva del sistema PHP (con clave)
                                   │        ├─ GET  productos de la empresa
                                   │        ├─ GET  cliente por cédula/RUC
                                   │        └─ POST crear cotización ─► número + PDF
                                   └─► responde al cliente con el PDF del sistema
```

La cotización hecha por WhatsApp aparece en el panel del sistema como cualquier otra, con su número oficial, y un asesor la puede seguir desde ahí.

## Por qué hace falta una API nueva

- `api/buscar.php` solo funciona con la sesión de una persona en el navegador (401 sin ella), devuelve máximo 15 productos y no dice empresa, unidad ni IVA.
- No hay forma de crear una cotización si no es por el formulario web.
- **Descartado:** que el bot entre con el usuario y contraseña de una persona y llene el formulario. Se rompe con cualquier cambio en la página y obliga a guardar una contraseña real.

## Reglas

- **Nada en producción sin probar antes en una copia (staging)**, con un respaldo de la base de datos hecho el mismo día.
- La API **no reemplaza** nada de lo que existe: son archivos nuevos (`api/v1/…`). `buscar.php` y las pantallas siguen igual.
- **El servidor manda en precios, totales y numeración.** El bot envía solo producto, cantidad y datos del cliente. El sistema recalcula todo desde su base de datos y nunca confía en los precios que mande el bot.
- **El bot no aplica descuentos ni precio especial.** Eso sigue siendo trabajo del asesor en el sistema.
- La clave de la API vive en el servidor (fuera del código) y en `servidor/.env` del bot. Nunca en git ni en el chat.
- Datos de prueba en staging. Nunca copiar datos reales de clientes al repo, a pruebas ni a la memoria.

---

> El sistema PHP lo mantiene **otra persona** y está hecho con Claude. Los pasos 0 a 3 y el 7 los hace esa persona con el prompt de [prompt-api-automatix.md](prompt-api-automatix.md). Nosotros hacemos el paso 4 cuando el contrato esté acordado.

## Paso 0: Acceso y respaldo (lo decide el negocio)

- [ ] Confirmar quién tiene el **código PHP**, la **base de datos** y el **hosting** de automatix.com.ec (ver pendiente en MEMORY.md).
- [ ] Conseguir acceso al código (idealmente en un repositorio git; si no existe, crearlo con una copia actual).
- [ ] Hacer un **respaldo** de la base de datos y de los archivos.
- [ ] Montar una **copia de prueba (staging)**: otra carpeta o subdominio (ej. `staging.automatix.com.ec`) o un Docker local con PHP + MySQL y la base de datos con datos de clientes anonimizados.

**Listo cuando:** hay una copia que funciona igual que producción y se puede tocar sin riesgo.

## Paso 1: Entender el sistema actual (solo leer)

- [ ] Versión de PHP, framework (si hay) y cómo se conecta a la base de datos (PDO, mysqli…).
- [ ] Tablas y columnas de: **empresas**, **productos** (¿por empresa?, ¿unidad?, ¿IVA?, ¿activo?), **clientes** (¿existe la tabla o el cliente solo vive dentro de la cotización?), **cotizaciones** e **ítems**.
- [ ] Cómo se **numera** una cotización y si el número es por empresa.
- [ ] Cómo se **calculan** subtotal, descuento, IVA y total (función reutilizable o código dentro de `cotizacion_nueva.php`).
- [ ] Cómo se **genera el PDF** (¿librería PHP?, ¿URL pública?, ¿enlace para compartir?).
- [ ] Qué **usuario** queda como autor de una cotización y qué ve cada usuario en el panel.
- [ ] Anotar todo en MEMORY.md (estructura, no datos).

**Listo cuando:** se sabe qué funciones del sistema se pueden reutilizar para no duplicar cálculos ni numeración.

## Paso 2: Definir el contrato de la API

Se escribe como documento (`api/v1/README.md` en el sistema PHP) antes de programar. Propuesta inicial, se ajusta con lo que salga del paso 1:

| Método | Ruta | Para qué |
|---|---|---|
| `GET` | `/api/v1/empresas` | Empresas activas: id, nombre, prefijo, logo. |
| `GET` | `/api/v1/productos?empresa_id=N` | **Todos** los productos activos de esa empresa: id, codigo, nombre, descripcion, precio, unidad, grava_iva. |
| `GET` | `/api/v1/clientes?identificacion=…` | Cliente por cédula o RUC: nombre, dirección (y teléfono/correo si existen). 404 si no existe. |
| `POST` | `/api/v1/cotizaciones` | Crea la cotización. Devuelve id, número, totales y URL del PDF. |
| `GET` | `/api/v1/cotizaciones/{id}/pdf` | El PDF de esa cotización. |

Cuerpo del `POST /api/v1/cotizaciones` (JSON):

```json
{
  "empresa_id": 2,
  "cliente": { "nombre": "…", "identificacion": "…", "direccion": "…", "telefono": "…" },
  "items": [{ "producto_id": 15, "cantidad": 5 }],
  "origen": "whatsapp",
  "referencia_externa": "chatwoot:123:msg:456"
}
```

Reglas del contrato:
- **Autenticación:** cabecera `Authorization: Bearer <clave>`. La clave se guarda **hasheada** en el servidor. Solo HTTPS. Sin cookies ni sesión. Sin CORS (solo la llama el bot).
- **Idempotencia:** `referencia_externa` es única. Si el bot reintenta, devuelve la misma cotización, sin crear otra ni gastar otro número.
- **Validación:** empresa activa; productos de esa empresa; cantidad > 0; cédula/RUC válidos (mismas reglas que `src/domain/validaciones.ts`); límites de largo en textos.
- **Cliente nuevo:** si la cédula/RUC no existe, se crea (o se guarda dentro de la cotización, según cómo funcione hoy).
- **Autor y estado:** la cotización queda a nombre de un usuario "Bot WhatsApp" y con el estado que decida el negocio (ver preguntas).
- **Errores** siempre en JSON: `{ "error": "codigo", "mensaje": "…" }` con 400/401/404/409/422/500.
- **Registro:** cada llamada queda en un log (sin datos personales completos) para poder auditar.
- **Límite de uso:** máximo N llamadas por minuto por clave.

**Listo cuando:** el usuario y quien mantiene el sistema aprueban el contrato.

## Paso 3: Programar la API en el sistema PHP (en staging)

- [ ] Carpeta nueva `api/v1/` con un punto de entrada común: autenticación por clave, respuestas JSON, manejo de errores, log.
- [ ] Consultas con **sentencias preparadas** (PDO) siempre.
- [ ] Reutilizar las funciones de cálculo y numeración del sistema (paso 1). Si están mezcladas con el HTML, sacarlas a un archivo compartido sin cambiar su comportamiento.
- [ ] Tabla o columna nueva para `origen` y `referencia_externa` (con índice único), mediante un script SQL versionado.
- [ ] Script para crear o rotar la clave del bot (imprime la clave una vez y guarda solo el hash).
- [ ] Pruebas con `curl` (o PHPUnit si el proyecto lo tiene) para cada ruta: sin clave → 401, clave mala → 401, producto de otra empresa → 422, reintento con la misma `referencia_externa` → misma cotización.
- [ ] Revisar que las pantallas actuales siguen funcionando igual (crear, ver y listar cotizaciones a mano).

**Listo cuando:** todas las rutas responden según el contrato en staging y las pantallas no cambiaron.

## Paso 4: Cambios en el bot (`servidor/`, rama aparte desde `docs/plan-chatwoot`)

- [ ] Variables nuevas en `servidor/.env.example`: `AUTOMATIX_API_URL` y `AUTOMATIX_API_CLAVE`. Si están vacías, el bot sigue con la lista de precios local (como hoy).
- [ ] Separar la lista de precios detrás de una interfaz `Catalogo` con dos versiones:
  - **Local:** la de hoy, desde `src/config/precios`.
  - **Remota:** la API, con caché de unos minutos y, si la API falla, la última copia buena.
- [ ] Soportar las **4 empresas** (Duocell, Duoprint, Positronics, Tech Led) que vienen de la API.
- [ ] Paso "identificación": buscar el cliente por cédula/RUC. Si existe, preguntar "¿La cotización es para *Nombre*, *Dirección*? SÍ / NO" en vez de pedir nombre y dirección.
- [ ] Al confirmar *SÍ*: `POST /api/v1/cotizaciones` y enviar al cliente **el PDF del sistema** con el número oficial. Ya no se generan PDF ni números en el bot.
- [ ] Si la API falla al crear: avisar al cliente, pasar la conversación a un asesor con nota privada y **no** inventar un número.
- [ ] El SQLite local queda solo para borradores e idempotencia de mensajes.
- [ ] Pruebas con la API simulada (`vi.fn`): catálogo, cliente existente y nuevo, creación, reintento, errores 401/422/500.
- [ ] `pnpm lint`, `pnpm test` y `pnpm build` sin errores.

**Listo cuando:** las pruebas pasan y el bot funciona con la API de staging.

## Paso 5: Prueba completa contra staging

- [ ] Chatwoot local + número de prueba de Meta + bot apuntando a la API de staging.
- [ ] Repetir las conversaciones de la prueba del 2026-12-09 con productos reales de staging.
- [ ] Comprobar en el panel del sistema (staging) que cada cotización aparece con número, cliente, ítems y totales correctos, y que el PDF que llegó a WhatsApp es el del sistema.
- [ ] Probar cliente existente y cliente nuevo.
- [ ] Probar la API caída: el cliente recibe aviso y la conversación pasa a un asesor.

## Paso 6: Paso a producción

> **Pedir confirmación al usuario antes de este paso.**

- [ ] Respaldo de la base de datos de producción el mismo día.
- [ ] Subir `api/v1/` y el script SQL a producción. Crear la clave de producción y ponerla en el `.env` del bot (en el servidor del bot, no en git).
- [ ] Probar primero solo con el número de prueba de Meta.
- [ ] Vigilar los logs de la API y del bot la primera semana.
- [ ] **Vuelta atrás:** vaciar `AUTOMATIX_API_URL` en el bot (vuelve a la lista local) o desactivar la clave en el servidor. La API nueva no toca las pantallas existentes, así que no hay nada más que revertir.

## Paso 7: Arreglos de seguridad del sistema actual (aparte, para quien lo mantiene)

Vistos al revisar la app el 2026-12-09; no dependen de la API pero conviene hacerlos:
- [ ] Escapar `p.nombre` (y demás campos) en la búsqueda de productos de `assets/js/app.js`: usar `textContent` en vez de `innerHTML` (posible XSS).
- [ ] Escapar `%` y `_` en el `LIKE` de `api/buscar.php`.
- [ ] Agregar token CSRF al formulario de cotización (y a los demás formularios POST).

## Preguntas para el negocio (antes del paso 2)

1. ¿Quién mantiene el sistema PHP y puede hacer o revisar estos cambios?
2. ¿Existe una copia de prueba o la armamos?
3. ¿Con qué **estado** quedan las cotizaciones del bot? ("enviada", o uno nuevo como "por revisar").
4. ¿A nombre de qué **usuario** quedan? (propuesta: un usuario "Bot WhatsApp").
5. ¿Los productos tienen **unidad** e **IVA** en la base de datos, o hay que agregarlos?
6. ¿Hay **tabla de clientes**? ¿El bot puede crear clientes nuevos?
7. ¿El PDF lo genera el sistema (recomendado, un solo diseño) o el bot?
8. ¿Todos los productos se pueden cotizar por WhatsApp, o algunos solo con un asesor?

## Después (fuera de este plan)

- La PWA de este repo podría usar la misma API para tener productos reales y numeración compartida (hoy es por dispositivo, ver MEMORY.md).
- Bot y Chatwoot en un servidor siempre encendido (ver "Después" en [plan-chatwoot-selfhost.md](plan-chatwoot-selfhost.md)).
