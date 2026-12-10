# Tarea: crear una API para el bot de WhatsApp en el sistema de cotizaciones

Vas a agregar una **API nueva, protegida con clave**, a este sistema de cotizaciones en PHP (el que corre en `https://automatix.com.ec/cotizaciones/`). La va a usar un **bot de WhatsApp** (un servidor Node.js aparte) para:
1. leer los productos reales de cada empresa;
2. buscar clientes por cédula o RUC;
3. crear cotizaciones en este sistema y obtener su número oficial y su PDF.

Las cotizaciones que cree el bot tienen que aparecer en el panel como cualquier otra, para que un asesor las siga desde aquí.

## Reglas (obligatorias)

- **No cambies el comportamiento de lo que ya existe.** Pantallas, formularios, `api/buscar.php`, numeración, cálculos y PDF siguen funcionando igual. La API va en archivos nuevos dentro de `api/v1/`.
  - Si necesitas reutilizar lógica que hoy está mezclada con HTML (cálculo de totales, numeración, PDF), sácala a un archivo compartido **sin cambiar su resultado**, y haz que la pantalla original la use.
- **Trabaja en una copia de prueba (staging) o en una rama.** No ejecutes migraciones ni subas archivos a producción. Al terminar, deja instrucciones para que una persona lo haga.
- **Antes de cambiar la base de datos**, muéstrame el script SQL y espera mi confirmación.
- **El servidor manda.** Precios, subtotal, IVA, total y número los calcula siempre este sistema desde su base de datos. El bot solo manda producto, cantidad y datos del cliente. Nunca aceptes precios del bot.
- **Sin descuentos ni precio especial desde la API.** Las cotizaciones del bot salen con precio de lista. Los descuentos los pone un asesor después, desde las pantallas.
- **Seguridad:**
  - Todas las consultas con sentencias preparadas (PDO o mysqli con parámetros).
  - Solo HTTPS, sin cookies ni sesión, sin CORS.
  - La clave se guarda **hasheada**, nunca en texto plano ni en el código.
- **Privacidad:** no escribas datos personales de clientes en logs, ejemplos, pruebas ni respuestas de error. En los ejemplos usa datos inventados.
- Código y mensajes en **español**, como el resto del sistema.

## Primero: revisa el sistema y cuéntame

Antes de programar, lee el código y la base de datos y respóndeme brevemente:
1. Versión de PHP, framework (si hay) y cómo se conecta a la base de datos.
2. Tablas y columnas de empresas, productos, clientes (¿existe la tabla o el cliente vive dentro de la cotización?), cotizaciones e ítems.
3. ¿Los productos están ligados a una empresa? ¿Tienen unidad, si cobran IVA y si están activos? Si falta algo, propón cómo agregarlo.
4. Cómo se numera una cotización y si el número es por empresa.
5. Dónde se calculan los totales y el IVA, y cómo se genera el PDF.
6. Qué usuario queda como autor y qué estados existen (hoy: enviada, aprobada, rechazada).
7. Qué cambios del contrato de abajo propones para encajar con el sistema.

Espera mi visto bueno antes de seguir.

## Contrato de la API

Base: `https://automatix.com.ec/cotizaciones/api/v1/`. Todas las respuestas son JSON en UTF-8. Los montos van en **centavos (enteros)**.

### Autenticación
- Cabecera `Authorization: Bearer <clave>` en todas las rutas.
- Sin clave o con clave inválida o desactivada: `401 {"error":"no_autorizado","mensaje":"…"}`.
- Tabla nueva `api_claves`: id, nombre, hash de la clave, activa, creada, ultimo_uso.
  - Para comparar, usa `password_verify`, o SHA-256 con `hash_equals`.
- Script de consola `api/v1/crear_clave.php` (solo se ejecuta por CLI y rechaza peticiones web). Crea una clave aleatoria de 32 bytes o más, la imprime **una sola vez** y guarda solo el hash. Debe permitir desactivar una clave.

### `GET /empresas`
```json
[{ "id": 2, "nombre": "Tech Led", "razon_social": "Tech Led S.A.", "prefijo": "TL", "iva_porcentaje": 15 }]
```

### `GET /productos?empresa_id=2`
Devuelve **todos** los productos activos de esa empresa, sin límite de 15.
```json
[{ "id": 15, "codigo": "TL-005", "nombre": "Tira LED 5 m", "descripcion": "…", "precio_centavos": 1200, "unidad": "rollo", "grava_iva": true }]
```
- Empresa inexistente o inactiva: `404`.

### `GET /clientes?identificacion=0999999999`
- Si existe: `200 { "nombre": "…", "identificacion": "…", "direccion": "…", "telefono": "…", "email": "…" }`.
- Si no existe: `404 {"error":"no_encontrado"}`.
- Identificación con formato inválido: `422`.

### `POST /cotizaciones`
Cuerpo:
```json
{
  "empresa_id": 2,
  "cliente": { "nombre": "Cliente de Prueba", "identificacion": "9999999999999", "direccion": "Av. de Prueba 123", "telefono": "", "email": "" },
  "items": [{ "producto_id": 15, "cantidad": 5 }],
  "origen": "whatsapp",
  "referencia_externa": "chatwoot:123:msg:456"
}
```

Validaciones (`422` con `{"error":"…","mensaje":"…","campo":"…"}`):
- La empresa existe y está activa.
- De 1 a 50 ítems. Cada producto existe, está activo y es **de esa empresa**.
- La cantidad es > 0 y como máximo 100000; se aceptan hasta 2 decimales.
- Cliente: nombre de 3 a 120 caracteres y dirección de 3 a 200.
- La identificación es una cédula válida (10 dígitos, módulo 10), un RUC válido (13 dígitos) o consumidor final `9999999999999`. En RUC de sociedades no exijas el dígito verificador módulo 11, porque el SRI emite RUC que no lo cumplen.

Comportamiento:
- **Cliente:** si la identificación ya existe, usa ese cliente y no le cambies los datos. Si no existe, créalo, o guárdalo dentro de la cotización si así funciona hoy.
- **Totales:** calcula con la **misma lógica** que las pantallas: precio de lista, IVA de la empresa e ítems sin IVA si los hay.
- **Número:** asígnalo con la **misma numeración** del sistema.
- **Autor y estado:** guarda como autor un usuario "Bot WhatsApp" (créalo si hace falta) y como estado `enviada`, salvo que yo te diga otro. Marca el origen `whatsapp`.
- **Sin duplicados:** `referencia_externa` es única. Si llega de nuevo, responde `200` con **la misma cotización**, sin crear otra ni gastar otro número. Guárdala en una columna nueva con índice único.
- **Atomicidad:** todo dentro de una **transacción**. Si algo falla, no queda nada a medias ni se consume un número.

Respuesta `201`:
```json
{
  "id": 81, "numero": "TL-000123", "empresa_id": 2, "fecha": "2026-12-09",
  "subtotal_centavos": 6000, "iva_centavos": 900, "total_centavos": 6900,
  "pdf_url": "https://automatix.com.ec/cotizaciones/api/v1/cotizaciones/81/pdf"
}
```

### `GET /cotizaciones/{id}/pdf`
- Devuelve el PDF del sistema (`Content-Type: application/pdf`), el mismo que se descarga desde las pantallas.
- Solo funciona con la clave y solo para cotizaciones creadas con `origen` `whatsapp`.

### Errores y registro
- Siempre JSON: `{"error":"codigo","mensaje":"texto en español"}`, con 400, 401, 404, 405, 409, 422, 429 o 500.
- En un 500 no muestres trazas ni SQL al cliente. Guarda el detalle en el log del servidor.
- Registra cada llamada: fecha, clave (por nombre), ruta, código de respuesta y duración. Sin datos personales.
- Límite simple: 60 peticiones por minuto por clave. Si pasa el límite, `429`.

## Arreglos de seguridad del sistema actual (aparte, en commits separados)

Al revisar la app se vieron estos problemas. Corrígelos sin cambiar lo que ve el usuario:
1. En `assets/js/app.js`, `buscarProductoInline` mete `p.nombre`, `p.codigo` y `p.precio` en la página con `innerHTML` sin escaparlos (posible XSS). Usa `textContent` o `escHtml`.
2. En `api/buscar.php`, escapa `%` y `_` del texto de búsqueda antes de usarlo en `LIKE`.
3. Agrega un token CSRF a los formularios POST (al menos el de nueva cotización), si no existe ya.

## Qué entregar

1. Los archivos de `api/v1/`, el script SQL de migración (no ejecutado en producción) y el script de claves.
2. `api/v1/README.md` con el contrato final, los cambios respecto a este documento si los hubo y ejemplos `curl` de cada ruta con datos inventados.
3. Pruebas: PHPUnit si el proyecto lo usa; si no, un script con `curl` que compruebe como mínimo:
   - sin clave → 401;
   - producto de otra empresa → 422;
   - cédula inválida → 422;
   - creación correcta → 201;
   - mismo `referencia_externa` → 200 con la misma cotización y sin número nuevo;
   - las pantallas actuales siguen creando, listando y mostrando cotizaciones igual.
4. Instrucciones paso a paso para producción: respaldo de la base de datos, migración, subida de archivos, creación de la clave y cómo desactivarla para volver atrás.
5. Un resumen corto de lo que cambiaste, lo que quedó pendiente y cualquier decisión que necesite mi respuesta.
