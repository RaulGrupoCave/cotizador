# Plantilla de artículo

Un artículo = **un problema y su solución**. Cada artículo es un archivo en `contenido/articulos/`, con el código como nombre: `PAN-002.md`.

Para escribir uno nuevo: copiar el bloque de abajo a un archivo nuevo, llenarlo y revisarlo con `pnpm contenido:revisar` (desde `bot/`). Los artículos de `contenido/articulos/` sirven de ejemplo.

```markdown
# PAN-000 — Título corto del problema

- Categoría: pantalla-en-negro
- Nivel: cliente
- Datos a pedir: codigo_pantalla, ciudad

## Problema

El síntoma, como lo diría el cliente.

## Cuándo aplica

Cuándo usar este artículo y cuándo no. Nombrar los artículos parecidos.

## Respuesta corta

La causa o la solución en una o dos frases.

## Frases

- la pantalla está en negro
- la pantalla no prende

## Pasos

1. Primera instrucción.
   Pregunta: ¿Ya se ve la imagen?
2. Segunda instrucción.
   Pregunta: ¿Ya se ve la imagen?
```

## Qué va en cada parte

| Parte | Obligatoria | Qué poner |
|---|---|---|
| Título (`# CÓDIGO — Título`) | Sí | Código: letras mayúsculas, guion y número. `PAN-` para pantallas, `PLA-` para la plataforma. No repetir un código que ya existe |
| Categoría | Sí | El identificador de una categoría que ya existe (lista abajo) |
| Nivel | No (por defecto `cliente`) | Quién puede resolverlo: `cliente`, `asesor` o `tecnico_en_sitio` |
| Datos a pedir | No | Lo que el bot pide antes de pasar a un asesor: `codigo_pantalla`, `foto`, `ciudad`, `usuario_plataforma` |
| Problema | Sí | Una o dos frases |
| Cuándo aplica | No | Sirve para no confundirlo con otro artículo parecido |
| Respuesta corta | No | Va antes de los pasos, o sola si no hacen falta pasos |
| Frases | Sí | Las distintas formas en que la gente dice el problema. Entre 8 y 15 |
| Pasos | Según el nivel | Ver abajo |

## Reglas

**Frases**
- Frases completas, como las escribe un cliente: "la pantalla no prende". Una palabra suelta ("pantalla") no sirve: coincide con casi todo.
- Poner las variantes: "no prende", "no enciende", "está apagada".
- No hace falta repetir una frase con y sin tilde ni con mayúsculas: el bot las trata igual.

**Pasos**
- Un paso = una sola acción, corta, en lenguaje simple. Se leen en el celular.
- El bot envía un paso, hace la pregunta y espera. "Sí" cierra el caso; "no" pasa al siguiente paso. Si se acaban los pasos, pasa a un asesor.
- La `Pregunta:` siempre pregunta si **el problema quedó resuelto** ("¿Ya se ve la imagen?"). No usar preguntas de diagnóstico ("¿hay internet?").
- Empezar por lo más fácil y lo más probable.

**Seguridad**
- Nunca pedir al cliente abrir equipos, tocar cableado eléctrico ni subir a estructuras.
- Lo máximo es apagar y encender, revisar que un cable esté conectado y revisar el internet.
- Si la solución pide más que eso, el artículo es de nivel `asesor` o `tecnico_en_sitio`.

**Nivel**
- `cliente`: el cliente lo resuelve solo. Lleva pasos, respuesta corta o las dos cosas.
- `asesor` o `tecnico_en_sitio`: el bot **no da pasos**. Reconoce el problema, pide los datos de "Datos a pedir" y pasa la conversación a un asesor. No lleva la parte `## Pasos`.

**Otros**
- No escribir nombres, teléfonos ni datos de clientes reales.
- Se pueden dejar notas que el bot no lee entre `<!--` y `-->`.

## Categorías que existen (al 2026-12-09)

| Identificador | Lo que lee el cliente |
|---|---|
| `contenido-no-se-actualiza` | Los videos no se actualizan |
| `pantalla-en-negro` | La pantalla está en negro |
| `pantalla-sin-contenido` | La pantalla está encendida pero no muestra nada |
| `licencia-caducada` | La licencia está caducada |

Una categoría nueva se pide a quien mantiene el bot: se crea en la base de datos, no desde un archivo.

## Del archivo al bot

Los comandos se corren desde la carpeta `bot/`.

1. `pnpm contenido:revisar` — revisa el formato de todos los archivos. No toca la base de datos.
2. `pnpm contenido:cargar` — sube los artículos nuevos como **borrador**. El bot no usa los borradores.
3. La persona responsable lee el artículo y lo aprueba.
4. `pnpm contenido:publicar PAN-000 --revisado-por "Nombre"` — lo publica. Desde ahí el bot lo usa.

Para corregir un artículo que ya está cargado: cambiar el archivo y correr `pnpm contenido:cargar --actualizar`. Si el artículo ya estaba publicado, el cambio llega a los clientes de inmediato. Con `--ensayo` se ve qué cambiaría sin guardar nada.
