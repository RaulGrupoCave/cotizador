import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import Anthropic, { toFile } from '@anthropic-ai/sdk';
import { db, transaction, UPLOAD_DIR } from './db.js';
import {
  saveUpload, saveGenerated, readAttachment, deleteAttachmentFiles, attachmentBlocks, UploadError,
} from './files.js';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.CLAUDE_EFFORT || 'medium';
const USE_FALLBACKS = process.env.REFUSAL_FALLBACKS !== 'off';
const BASE_PROMPT = process.env.SYSTEM_PROMPT || [
  'Eres el asistente interno del equipo de Grupo Cave.',
  'Responde en español salvo que el usuario escriba en otro idioma.',
  'Los usuarios adjuntan presentaciones de PowerPoint, imágenes y PDF. El texto de cada presentación llega transcrito diapositiva a diapositiva junto con sus imágenes, y además cada archivo adjunto está disponible, tal cual se subió, en el contenedor de ejecución de código.',
  'Cuando el usuario pida cambios en un archivo o pida un documento nuevo, no te limites a describirlo: trabaja sobre el archivo original en el contenedor y entrega el archivo resultante. Conserva el diseño y todo lo que no se pidió cambiar, guarda el resultado con un nombre claro y entrega solo el archivo final, sin archivos intermedios.',
  'Acompaña cada archivo con un resumen breve de lo que cambiaste. Para preguntas que no requieren un archivo, responde solo con texto.',
  'Si un dato no aparece en los archivos o en la conversación, dilo en lugar de suponerlo.',
].join(' ');

// Cada imagen que Claude abre dentro del contenedor se vuelve a cobrar en todos los pasos
// siguientes, y una captura a tamaño completo puede costar cientos de miles de tokens.
const COST_RULES = [
  'Control de costes (obligatorio): cada imagen que abres en el contenedor es muy cara en tokens.',
  'No abras con el visor las imágenes originales ni renders a tamaño completo; las imágenes que adjunta el usuario ya las ves en el mensaje.',
  'Verifica tu trabajo con comprobaciones de estructura y de texto (script de validación, lectura con python-pptx, dimensiones con PIL).',
  'Como máximo haz una única comprobación visual, al final del trabajo y solo si cambiaste la apariencia de una diapositiva: une las diapositivas afectadas en una sola imagen JPEG de 800 px de ancho como máximo, calidad 50 y menos de 40 KB, y abre únicamente esa.',
  'Trabaja con el menor número de pasos posible, agrupando comandos en una misma ejecución.',
].join(' ');

const SYSTEM_PROMPT = `${BASE_PROMPT}

${COST_RULES}`;

// Claude edita y crea archivos en un contenedor de ejecución de código de la API,
// con las skills oficiales para cada formato.
const TOOLS = [{ type: 'code_execution_20260521', name: 'code_execution' }];
const SKILLS = ['pptx', 'xlsx', 'docx', 'pdf'].map((skill_id) => ({ type: 'anthropic', skill_id, version: 'latest' }));
const BETAS = ['code-execution-2025-08-25'];
if (USE_FALLBACKS) BETAS.push('server-side-fallback-2026-07-01');

// Al cambiar las instrucciones o las herramientas, los bloques de razonamiento guardados dejan
// de ser válidos para la API: se quitan del historial (el texto y el uso de herramientas se conservan).
{
  const hash = crypto.createHash('sha256').update(JSON.stringify([SYSTEM_PROMPT, TOOLS, SKILLS])).digest('hex');
  if (db.prepare("SELECT value FROM meta WHERE key = 'prompt_hash'").get()?.value !== hash) {
    transaction(() => {
      const update = db.prepare('UPDATE messages SET content_json = ? WHERE id = ?');
      for (const row of db.prepare('SELECT id, content_json FROM messages WHERE content_json IS NOT NULL').all()) {
        const stored = JSON.parse(row.content_json);
        const turns = (stored.turns ?? [stored])
          .map((content) => content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking'));
        update.run(JSON.stringify({ turns }), row.id);
      }
      db.prepare("INSERT INTO meta (key, value) VALUES ('prompt_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(hash);
    });
  }
}

const MAX_CONTINUATIONS = 8;
const MAX_GENERATED_BYTES = 100 * 1024 * 1024;

// Precios en USD por millón de tokens: [entrada, salida, lectura de caché].
const PRICES = {
  'claude-opus-5-5': [4, 20, 0.2],
  'claude-opus-5': [5, 25, 0.5],
  'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-fable-5-2': [8, 40, 0.2],
};

function withCost(usage) {
  const price = PRICES[usage.model];
  if (!price) return { ...usage, cost: null };
  const [input, output, cacheRead] = price;
  const cost = (usage.input * input + usage.cache_write * input * 1.25 + usage.cache_read * cacheRead + usage.output * output) / 1e6;
  return { ...usage, cost: Math.round(cost * 10000) / 10000 };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 10 },
});

let client;
const anthropic = () => (client ??= new Anthropic());

export const chatRouter = express.Router();

function ownedConversation(req, res) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!conv) res.status(404).json({ error: 'Conversación no encontrada.' });
  return conv;
}

const publicAttachment = (a) => ({
  id: a.id, kind: a.kind, filename: a.filename, size: a.size, note: a.note, generated: Boolean(a.generated),
});

function loadMessages(conversationId) {
  const messages = db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id').all(conversationId);
  const atts = db.prepare(`
    SELECT a.* FROM attachments a JOIN messages m ON m.id = a.message_id
    WHERE m.conversation_id = ? ORDER BY a.rowid`).all(conversationId);
  for (const m of messages) m.attachments = atts.filter((a) => a.message_id === m.id);
  return messages;
}

const insertAttachment = (a, userId, messageId, generated) => db.prepare(`
  INSERT INTO attachments (id, user_id, message_id, kind, filename, mime, size, path, parts_json, note, generated, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  .run(a.id, userId, messageId, a.kind, a.filename, a.mime, a.size, a.path, a.parts_json, a.note, generated ? 1 : 0, Date.now());

chatRouter.get('/conversations', (req, res) => {
  const rows = db.prepare('SELECT id, title, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user.id);
  res.json({ conversations: rows });
});

chatRouter.post('/conversations', (req, res) => {
  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare('INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, req.user.id, 'Nueva conversación', now, now);
  res.json({ conversation: { id, title: 'Nueva conversación', updated_at: now } });
});

chatRouter.get('/conversations/:id', (req, res) => {
  const conv = ownedConversation(req, res);
  if (!conv) return;
  res.json({
    conversation: { id: conv.id, title: conv.title, updated_at: conv.updated_at },
    messages: loadMessages(conv.id).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      attachments: m.attachments.map(publicAttachment),
      usage: m.usage_json ? JSON.parse(m.usage_json) : null,
    })),
  });
});

chatRouter.patch('/conversations/:id', (req, res) => {
  const conv = ownedConversation(req, res);
  if (!conv) return;
  const title = String(req.body?.title || '').trim().slice(0, 120);
  if (!title) return res.status(400).json({ error: 'El título no puede estar vacío.' });
  db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title, conv.id);
  res.json({ ok: true });
});

chatRouter.delete('/conversations/:id', (req, res) => {
  const conv = ownedConversation(req, res);
  if (!conv) return;
  const atts = loadMessages(conv.id).flatMap((m) => m.attachments);
  db.prepare('DELETE FROM conversations WHERE id = ?').run(conv.id);
  for (const a of atts) {
    deleteAttachmentFiles(a);
    // Borra también la copia subida a la Files API de Claude.
    if (a.file_id) anthropic().files.delete(a.file_id).catch(() => {});
  }
  res.json({ ok: true });
});

chatRouter.get('/attachments/:id', (req, res) => {
  const att = db.prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!att) return res.status(404).json({ error: 'Archivo no encontrado.' });
  res.setHeader('Content-Type', att.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  const disposition = att.kind === 'image' ? 'inline' : 'attachment';
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(att.filename)}`);
  res.sendFile(path.join(UPLOAD_DIR, att.path));
});

/** Sube el adjunto a la Files API (una sola vez) para poder montarlo en el contenedor. */
async function containerUpload(att) {
  if (!att.file_id) {
    const uploaded = await anthropic().files.upload({
      file: await toFile(readAttachment(att), att.filename, { type: att.mime }),
    });
    att.file_id = uploaded.id;
    db.prepare('UPDATE attachments SET file_id = ? WHERE id = ?').run(uploaded.id, att.id);
  }
  return { type: 'container_upload', file_id: att.file_id };
}

/**
 * Reconstruye el historial para la API. Debe producir siempre lo mismo para los mensajes
 * ya enviados: el historial solo crece por el final (caché y bloques de razonamiento).
 */
async function toApiMessages(messages) {
  const out = [];
  let generated = []; // archivos creados por Claude desde el último mensaje del usuario
  for (const m of messages) {
    if (m.role === 'user') {
      const content = [];
      if (generated.length) {
        // Cada petición usa un contenedor nuevo: se vuelven a montar los archivos ya entregados.
        for (const a of generated) content.push(await containerUpload(a));
        content.push({
          type: 'text',
          text: `[Archivos que entregaste antes, disponibles de nuevo en el contenedor: ${generated.map((a) => a.filename).join(', ')}]\n`,
        });
        generated = [];
      }
      for (const a of m.attachments) {
        content.push(...attachmentBlocks(a), await containerUpload(a));
      }
      if (m.text) content.push({ type: 'text', text: m.text });
      out.push({ role: 'user', content });
    } else {
      generated.push(...m.attachments);
      // Se reenvía la respuesta tal cual la devolvió la API (razonamiento y uso de herramientas incluidos).
      const stored = m.content_json ? JSON.parse(m.content_json) : null;
      const turns = stored?.turns ?? (stored ? [stored] : [m.text]);
      for (const content of turns) {
        if (content.length) out.push({ role: 'assistant', content });
      }
    }
  }
  return out;
}

/** Ids de los archivos que Claude dejó como resultado en el contenedor. */
function generatedFileIds(turns) {
  const ids = new Set();
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (typeof node.file_id === 'string') ids.add(node.file_id);
    Object.values(node).forEach(walk);
  };
  for (const content of turns) {
    for (const block of content) {
      if (typeof block.type === 'string' && block.type.endsWith('_tool_result')) walk(block.content);
    }
  }
  return [...ids];
}

function describeError(err) {
  if (err instanceof Anthropic.AuthenticationError) {
    return 'La clave de API de Claude no es válida. Revisa ANTHROPIC_API_KEY en el archivo .env.';
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return `La clave de API no tiene acceso al modelo ${MODEL} o a la ejecución de código.`;
  }
  if (err instanceof Anthropic.NotFoundError) {
    return `El modelo "${MODEL}" no existe o no está disponible para esta clave.`;
  }
  if (err instanceof Anthropic.RateLimitError) {
    return 'Se alcanzó el límite de uso de la API. Espera un momento e inténtalo de nuevo.';
  }
  if (err instanceof Anthropic.BadRequestError) {
    return `La API rechazó la solicitud: ${err.message}`;
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return 'No se pudo conectar con la API de Claude. Revisa la conexión a internet.';
  }
  if (err instanceof Anthropic.APIError) {
    return `Error de la API de Claude (${err.status ?? 'sin código'}). Inténtalo de nuevo.`;
  }
  if (/api[_ ]?key|authToken|credentials/i.test(err?.message || '')) {
    return 'Falta la clave de API de Claude. Añade ANTHROPIC_API_KEY al archivo .env y reinicia el servidor.';
  }
  return 'Ocurrió un error inesperado al generar la respuesta.';
}

chatRouter.post('/conversations/:id/messages', upload.array('files', 10), async (req, res) => {
  const conv = ownedConversation(req, res);
  if (!conv) return;

  const text = String(req.body?.text || '').trim();
  const files = req.files || [];
  if (!text && files.length === 0) {
    return res.status(400).json({ error: 'Escribe un mensaje o adjunta un archivo.' });
  }

  // 1. Guardar archivos y mensaje del usuario.
  const saved = [];
  try {
    for (const file of files) saved.push(await saveUpload(file, req.user.id));
  } catch (err) {
    for (const a of saved) deleteAttachmentFiles(a);
    if (err instanceof UploadError) return res.status(400).json({ error: err.message });
    throw err;
  }

  const now = Date.now();
  const isFirst = !db.prepare('SELECT 1 FROM messages WHERE conversation_id = ?').get(conv.id);
  const title = isFirst
    ? (text || saved[0].filename).replace(/\s+/g, ' ').slice(0, 60)
    : conv.title;

  const userMessageId = transaction(() => {
    const info = db.prepare('INSERT INTO messages (conversation_id, role, text, created_at) VALUES (?, ?, ?, ?)')
      .run(conv.id, 'user', text, now);
    const messageId = Number(info.lastInsertRowid);
    for (const a of saved) insertAttachment(a, req.user.id, messageId, false);
    db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?').run(title, now, conv.id);
    return messageId;
  });

  // 2. Responder en streaming (una línea JSON por evento).
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  const send = (event) => { if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`); };

  send({ type: 'start', title, userMessage: { id: userMessageId, attachments: saved.map(publicAttachment) } });

  let stream;
  let partial = '';
  let finished = false;
  res.on('close', () => { if (!finished) stream?.abort(); });

  const usage = { model: MODEL, requests: 0, input: 0, cache_read: 0, cache_write: 0, output: 0 };
  const turns = []; // contenido de cada respuesta de la API en este turno

  const saveAssistant = (replyText, generated = []) => transaction(() => {
    const info = db.prepare(`
      INSERT INTO messages (conversation_id, role, text, content_json, usage_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .run(
        conv.id, 'assistant', replyText,
        turns.length ? JSON.stringify({ turns }) : null,
        usage.requests ? JSON.stringify(withCost(usage)) : null,
        Date.now(),
      );
    for (const a of generated) insertAttachment(a, req.user.id, Number(info.lastInsertRowid), true);
    db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(Date.now(), conv.id);
  });

  try {
    const messages = await toApiMessages(loadMessages(conv.id));
    let containerId = null;
    let message;

    for (let i = 0; ; i++) {
      const params = {
        model: MODEL,
        max_tokens: 64000,
        system: SYSTEM_PROMPT,
        output_config: { effort: EFFORT },
        cache_control: { type: 'ephemeral' },
        betas: BETAS,
        tools: TOOLS,
        container: containerId ? { id: containerId, skills: SKILLS } : { skills: SKILLS },
        messages,
      };
      // Si el modelo rechaza la solicitud, la API la reintenta en un modelo alternativo.
      if (USE_FALLBACKS) params.fallbacks = 'default';

      stream = anthropic().beta.messages.stream(params);

      for await (const event of stream) {
        if (event.type === 'content_block_start') {
          const type = event.content_block.type;
          if (type === 'thinking') send({ type: 'status', text: 'Pensando…' });
          else if (type === 'server_tool_use') {
            // Lo escrito antes de usar una herramienta son notas de trabajo: solo se muestra la respuesta final.
            if (partial) { partial = ''; send({ type: 'reset' }); }
            send({ type: 'status', text: 'Trabajando en los archivos…' });
          } else if (type === 'text' && partial) {
            partial += '\n\n';
            send({ type: 'delta', text: '\n\n' });
          }
        } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          partial += event.delta.text;
          send({ type: 'delta', text: event.delta.text });
        }
      }

      message = await stream.finalMessage();
      turns.push(message.content);
      usage.requests++;
      usage.input += message.usage.input_tokens ?? 0;
      usage.cache_read += message.usage.cache_read_input_tokens ?? 0;
      usage.cache_write += message.usage.cache_creation_input_tokens ?? 0;
      usage.output += message.usage.output_tokens ?? 0;

      // pause_turn: el trabajo en el contenedor sigue; se reenvía lo recibido para continuar.
      if (message.stop_reason !== 'pause_turn' || i >= MAX_CONTINUATIONS) break;
      containerId = message.container?.id ?? containerId;
      messages.push({ role: 'assistant', content: message.content });
      send({ type: 'status', text: 'Trabajando en los archivos…' });
    }

    if (message.stop_reason === 'refusal') {
      send({ type: 'error', error: 'Claude no puede responder a esta solicitud por motivos de seguridad.' });
      send({ type: 'done', usage: withCost(usage), files: [] });
      return;
    }

    // 3. Descargar los archivos que Claude generó.
    const generated = [];
    const fileIds = generatedFileIds(turns);
    if (fileIds.length) send({ type: 'status', text: 'Descargando archivos…' });
    for (const fileId of fileIds) {
      try {
        const meta = await anthropic().files.retrieveMetadata(fileId);
        if (meta.size_bytes > MAX_GENERATED_BYTES) {
          send({ type: 'notice', text: `"${meta.filename}" es demasiado grande para descargarlo.` });
          continue;
        }
        const body = await anthropic().files.download(fileId);
        const buffer = Buffer.from(await body.arrayBuffer());
        const file = saveGenerated(buffer, meta.filename, meta.mime_type, req.user.id);
        // Si Claude guardó varias versiones con el mismo nombre, queda la última.
        const previous = generated.findIndex((a) => a.filename === file.filename);
        if (previous >= 0) deleteAttachmentFiles(generated.splice(previous, 1)[0]);
        generated.push(file);
      } catch (err) {
        console.error('[archivo generado]', fileId, err);
        send({ type: 'notice', text: 'No se pudo descargar uno de los archivos generados.' });
      }
    }

    saveAssistant(partial, generated);

    if (message.stop_reason === 'max_tokens') {
      send({ type: 'notice', text: 'La respuesta se cortó por alcanzar el límite de longitud. Pide que continúe.' });
    } else if (message.stop_reason === 'pause_turn') {
      send({ type: 'notice', text: 'El trabajo quedó a medias por su duración. Escribe "continúa" para seguir.' });
    }
    send({ type: 'done', usage: withCost(usage), files: generated.map((a) => publicAttachment({ ...a, generated: true })) });
  } catch (err) {
    // Respuesta interrumpida: se guarda solo el texto recibido (sin bloques de herramientas a medias).
    turns.length = 0;
    if (!(err instanceof Anthropic.APIUserAbortError)) {
      console.error('[chat]', err);
      send({ type: 'error', error: describeError(err) });
    }
    if (partial) saveAssistant(partial);
    if (usage.requests) send({ type: 'done', usage: withCost(usage), files: [] });
  } finally {
    finished = true;
    res.end();
  }
});
