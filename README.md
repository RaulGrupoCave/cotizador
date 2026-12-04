# Cotizador IA

Chat web con la API de Claude. Cada usuario tiene su cuenta y solo ve sus propias
conversaciones y archivos. Admite presentaciones `.pptx`, imágenes (JPG, PNG, GIF, WebP) y PDF.

## Puesta en marcha

Requiere Node.js 22.13 o superior.

```powershell
npm install
Copy-Item .env.example .env   # y escribe tu clave en ANTHROPIC_API_KEY
npm start
```

Abre http://localhost:3000, crea una cuenta y empieza a chatear.

## Configuración (`.env`)

| Variable | Para qué sirve |
|---|---|
| `ANTHROPIC_API_KEY` | Clave de la API de Claude. Se queda en el servidor; nunca llega al navegador. |
| `CLAUDE_MODEL` | Modelo. Por defecto `claude-opus-5-5`. |
| `CLAUDE_EFFORT` | Profundidad de razonamiento (`low`…`max`). Por defecto `medium`. |
| `REGISTRATION_CODE` | Si se define, hace falta ese código para crear una cuenta. |
| `PORT` | Puerto del servidor (3000). |
| `SYSTEM_PROMPT` | Instrucciones de sistema del asistente. |
| `TRUST_PROXY` | Ponlo a `1` si la app va detrás de un proxy HTTPS (nginx, etc.). |

## Cómo funciona

- **Servidor** (`server/`): Express. `auth.js` gestiona usuarios y sesiones (contraseñas con
  scrypt, cookie `HttpOnly`); `chat.js` las conversaciones y el streaming con Claude;
  `files.js` valida los archivos y extrae el contenido de los `.pptx`.
- **Datos** (`data/`, fuera de git): base SQLite `app.db` y los archivos subidos en
  `uploads/<id de usuario>/`. Para hacer copia de seguridad basta con copiar esa carpeta.
- **Interfaz** (`public/`): HTML, CSS y JavaScript sin paso de compilación.

### Archivos de vuelta y consumo de tokens

Cuando pides cambios, Claude no responde solo con texto: edita el archivo real en un
contenedor de ejecución de código de la API (con las skills oficiales de `pptx`, `xlsx`,
`docx` y `pdf`) y la app descarga el resultado, que aparece bajo la respuesta para
descargar. Los archivos entregados siguen disponibles en los turnos siguientes, así que se
pueden pedir cambios encadenados.

Bajo cada respuesta se muestran los tokens de entrada (y cuántos salieron de la caché),
los de salida y el coste aproximado; arriba a la derecha, el acumulado de la conversación.
El coste se calcula con los precios de lista del modelo y no incluye el tiempo de uso del
contenedor, que la API factura aparte.

Para montar los archivos en el contenedor, la app los sube a la Files API de tu cuenta de
Claude. Se borran de allí al eliminar la conversación.

### Presentaciones

De cada `.pptx` se envía a Claude el texto de cada diapositiva (en su orden real), las notas
del orador y hasta 20 imágenes incrustadas. Lo que Claude **no** ve: el diseño de la
diapositiva, los gráficos nativos de PowerPoint y las imágenes vectoriales (EMF/WMF); la app
indica cuántas imágenes quedaron fuera. El formato antiguo `.ppt` no se admite: hay que
guardarlo como `.pptx`.

Las imágenes grandes se reducen en el navegador (máx. 2000 px) antes de subirse.
