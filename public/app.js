/* global marked, DOMPurify */
const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const state = {
  user: null,
  conversations: [],
  currentId: null,
  pending: [],        // archivos por enviar: { file, previewUrl }
  streaming: null,    // AbortController mientras se genera una respuesta
  registerMode: false,
  codeRequired: false,
};

const MAX_FILES = 10;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES = 3_000_000;
const MAX_IMAGE_SIDE = 2000;

async function api(path, options = {}) {
  const opts = { ...options, headers: { ...options.headers } };
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(`/api${path}`, opts);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.user) { showAuth(); throw new Error(data.error); }
  if (!res.ok) throw new Error(data.error || 'Ocurrió un error. Inténtalo de nuevo.');
  return data;
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') { node.target = '_blank'; node.rel = 'noopener noreferrer'; }
});
const renderMarkdown = (text) => DOMPurify.sanitize(marked.parse(text, { breaks: true, gfm: true }));

/* ---------- Acceso ---------- */

function showAuth() {
  state.user = null;
  $('#app').hidden = true;
  $('#auth').hidden = false;
  setAuthMode(false);
}

function setAuthMode(register) {
  state.registerMode = register;
  $('#auth-title').textContent = register ? 'Crea tu cuenta' : 'Inicia sesión';
  $('#auth-submit').textContent = register ? 'Crear cuenta' : 'Entrar';
  $('#auth-switch-text').textContent = register ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?';
  $('#auth-switch').textContent = register ? 'Iniciar sesión' : 'Crear una cuenta';
  $('#field-name').hidden = !register;
  $('#field-code').hidden = !(register && state.codeRequired);
  $('#auth-form').elements.password.autocomplete = register ? 'new-password' : 'current-password';
  $('#auth-error').hidden = true;
}

$('#auth-switch').addEventListener('click', () => setAuthMode(!state.registerMode));

$('#auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const errorBox = $('#auth-error');
  errorBox.hidden = true;
  $('#auth-submit').disabled = true;
  try {
    const body = { email: f.email.value, password: f.password.value };
    if (state.registerMode) Object.assign(body, { name: f.name.value, code: f.code.value });
    const { user } = await api(state.registerMode ? '/auth/register' : '/auth/login', { method: 'POST', body });
    e.target.reset();
    await enterApp(user);
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.hidden = false;
  } finally {
    $('#auth-submit').disabled = false;
  }
});

$('#logout').addEventListener('click', async () => {
  state.streaming?.abort();
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  history.replaceState(null, '', location.pathname);
  showAuth();
});

/* ---------- Conversaciones ---------- */

async function enterApp(user) {
  state.user = user;
  $('#auth').hidden = true;
  $('#app').hidden = false;
  $('#user-name').textContent = user.name;
  $('#user-email').textContent = user.email;
  await refreshConversations();
  const fromHash = location.hash.slice(1);
  if (fromHash && state.conversations.some((c) => c.id === fromHash)) await openConversation(fromHash);
  else newChat();
}

async function refreshConversations() {
  state.conversations = (await api('/conversations')).conversations;
  renderSidebar();
}

function renderSidebar() {
  const list = $('#conv-list');
  list.replaceChildren();
  if (state.conversations.length === 0) {
    list.append(el('div', { className: 'conv-empty', textContent: 'Aún no tienes conversaciones.' }));
    return;
  }
  for (const c of state.conversations) {
    const open = el('button', { className: 'conv-open', textContent: c.title, title: c.title });
    open.addEventListener('click', () => openConversation(c.id));
    const del = el('button', { className: 'conv-delete', textContent: '×', title: 'Eliminar conversación' });
    del.setAttribute('aria-label', `Eliminar "${c.title}"`);
    del.addEventListener('click', () => deleteConversation(c));
    list.append(el('div', { className: `conv${c.id === state.currentId ? ' active' : ''}` }, open, del));
  }
}

function setCurrent(id, title) {
  state.currentId = id;
  $('#chat-title').textContent = title;
  history.replaceState(null, '', id ? `#${id}` : location.pathname);
  $('#app').classList.remove('menu-open');
  renderSidebar();
}

function newChat() {
  state.streaming?.abort();
  setCurrent(null, 'Nueva conversación');
  resetUsage();
  $('#thread').replaceChildren(el('div', { className: 'empty' },
    el('h3', { textContent: `Hola, ${state.user.name.split(' ')[0]}` }),
    el('p', { textContent: 'Adjunta una presentación (.pptx) o imágenes y pide los cambios que necesites: recibirás el archivo modificado para descargar.' }),
  ));
  $('#input').focus();
}

async function openConversation(id) {
  state.streaming?.abort();
  let data;
  try {
    data = await api(`/conversations/${id}`);
  } catch {
    await refreshConversations();
    return newChat();
  }
  setCurrent(id, data.conversation.title);
  resetUsage();
  const thread = $('#thread');
  thread.replaceChildren();
  for (const m of data.messages) {
    if (m.role === 'user') {
      thread.append(userMessage(m.text, m.attachments.map((a) => ({
        name: a.filename, kind: a.kind, note: a.note, url: `/api/attachments/${a.id}`,
      }))));
    } else {
      const node = assistantMessage();
      node.body.innerHTML = renderMarkdown(m.text);
      node.finish({ files: m.attachments, usage: m.usage });
      addUsage(m.usage);
      thread.append(node.root);
    }
  }
  scrollToBottom(true);
  $('#input').focus();
}

async function deleteConversation(c) {
  if (!confirm(`¿Eliminar "${c.title}" y sus archivos? No se puede deshacer.`)) return;
  await api(`/conversations/${c.id}`, { method: 'DELETE' });
  if (c.id === state.currentId) newChat();
  await refreshConversations();
}

$('#new-chat').addEventListener('click', newChat);
$('#menu').addEventListener('click', () => $('#app').classList.add('menu-open'));
$('#scrim').addEventListener('click', () => $('#app').classList.remove('menu-open'));

/* ---------- Mensajes ---------- */

const kindOf = (file) => (file.type.startsWith('image/') ? 'image' : /\.pdf$/i.test(file.name) ? 'pdf' : 'pptx');
const kindLabel = { pptx: 'PPT', pdf: 'PDF', image: 'IMG' };
const extLabel = (name) => (name.match(/\.([a-z0-9]{1,4})$/i)?.[1] || 'DOC').toUpperCase();

const fmt = (n) => Number(n || 0).toLocaleString('es');
const fmtCost = (c) => `≈ US$ ${c.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: c < 1 ? 4 : 2 })}`;
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toLocaleString('es', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function usageText(u) {
  const input = u.input + u.cache_read + u.cache_write;
  let text = `Tokens: ${fmt(input)} de entrada`;
  if (u.cache_read) text += ` (${fmt(u.cache_read)} desde caché)`;
  text += ` · ${fmt(u.output)} de salida`;
  if (u.cost != null) text += ` · ${fmtCost(u.cost)}`;
  return text;
}

// Consumo acumulado de la conversación abierta.
const total = { tokens: 0, cost: 0, hasCost: false };
function addUsage(u) {
  if (!u) return;
  total.tokens += u.input + u.cache_read + u.cache_write + u.output;
  if (u.cost != null) { total.cost += u.cost; total.hasCost = true; }
  renderTotal();
}
function resetUsage() { total.tokens = 0; total.cost = 0; total.hasCost = false; renderTotal(); }
function renderTotal() {
  const box = $('#chat-total');
  box.hidden = total.tokens === 0;
  box.textContent = `Conversación: ${fmt(total.tokens)} tokens${total.hasCost ? ` · ${fmtCost(total.cost)}` : ''}`;
}

function fileChip({ name, kind, note, url }, onRemove) {
  if (kind === 'image' && url && !onRemove) {
    const link = el('a', { className: 'file image-only', href: url, target: '_blank', title: name });
    link.append(el('img', { src: url, alt: name, loading: 'lazy' }));
    return link;
  }
  const chip = el(url && !onRemove ? 'a' : 'div', { className: 'file' });
  if (chip.tagName === 'A') { chip.href = url; chip.title = 'Descargar'; }
  chip.append(kind === 'image' && url
    ? el('img', { className: 'file-thumb', src: url, alt: '' })
    : el('div', { className: 'file-icon', textContent: kindLabel[kind] || extLabel(name) }));
  const meta = el('div', { className: 'file-meta' }, el('div', { className: 'file-name', textContent: name, title: name }));
  if (note) meta.append(el('div', { className: 'file-note', textContent: note }));
  chip.append(meta);
  if (onRemove) {
    const remove = el('button', { type: 'button', className: 'file-remove', textContent: '×', title: 'Quitar' });
    remove.setAttribute('aria-label', `Quitar ${name}`);
    remove.addEventListener('click', onRemove);
    chip.append(remove);
  }
  return chip;
}

function userMessage(text, files) {
  const root = el('div', { className: 'msg user' });
  if (files.length) root.append(el('div', { className: 'files' }, ...files.map((f) => fileChip(f))));
  if (text) root.append(el('div', { className: 'bubble', textContent: text }));
  return root;
}

function assistantMessage() {
  const body = el('div', { className: 'markdown' });
  const root = el('div', { className: 'msg assistant' }, body);
  // Archivos generados por Claude y consumo de tokens de la respuesta.
  const finish = ({ files = [], usage } = {}) => {
    if (files.length) {
      root.append(el('div', { className: 'files' }, ...files.map((a) => {
        const url = `/api/attachments/${a.id}`;
        if (a.kind === 'image') return fileChip({ name: a.filename, kind: 'image', url });
        const chip = fileChip({ name: a.filename, kind: a.kind, note: `${fmtSize(a.size)} · Descargar`, url });
        chip.download = a.filename;
        chip.classList.add('generated');
        return chip;
      })));
    }
    if (usage) root.append(el('div', { className: 'usage', textContent: usageText(usage) }));
  };
  return { root, body, finish };
}

function scrollToBottom(force) {
  const box = $('#messages');
  if (force || box.scrollHeight - box.scrollTop - box.clientHeight < 120) box.scrollTop = box.scrollHeight;
}

/* ---------- Archivos adjuntos ---------- */

// Reduce las imágenes grandes en el navegador para respetar los límites de la API.
async function prepareFile(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const supported = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (scale === 1 && supported && file.size <= MAX_IMAGE_BYTES) return file;
  const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}

async function addFiles(fileList) {
  for (const original of fileList) {
    if (state.pending.length >= MAX_FILES) {
      alert(`Puedes adjuntar hasta ${MAX_FILES} archivos por mensaje.`);
      break;
    }
    if (/\.ppt$/i.test(original.name)) {
      alert(`"${original.name}" está en el formato antiguo .ppt. Guárdalo como .pptx en PowerPoint y vuelve a subirlo.`);
      continue;
    }
    if (original.size > MAX_FILE_BYTES) {
      alert(`"${original.name}" supera el máximo de 50 MB.`);
      continue;
    }
    const file = await prepareFile(original);
    state.pending.push({ file, previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null });
  }
  renderPending();
}

function renderPending() {
  $('#pending').replaceChildren(...state.pending.map((p, i) => fileChip(
    { name: p.file.name, kind: kindOf(p.file), url: p.previewUrl },
    () => { state.pending.splice(i, 1); renderPending(); },
  )));
}

$('#attach').addEventListener('click', () => $('#file-input').click());
$('#file-input').addEventListener('change', async (e) => {
  await addFiles([...e.target.files]);
  e.target.value = '';
});

$('#input').addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); addFiles(files); }
});

const main = document.querySelector('.main');
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
main.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; main.classList.add('dragging'); } });
main.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; main.classList.remove('dragging'); } });
main.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
main.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  main.classList.remove('dragging');
  addFiles([...e.dataTransfer.files]);
});

/* ---------- Envío ---------- */

const input = $('#input');
const autoGrow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 200)}px`; };
input.addEventListener('input', autoGrow);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer').requestSubmit(); }
});

function setStreaming(controller) {
  state.streaming = controller;
  const send = $('#send');
  send.textContent = controller ? 'Detener' : 'Enviar';
  send.classList.toggle('stop', Boolean(controller));
}

$('#composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.streaming) return state.streaming.abort();

  const text = input.value.trim();
  const pending = state.pending;
  if (!text && pending.length === 0) return;

  const controller = new AbortController();
  setStreaming(controller);

  const thread = $('#thread');
  thread.querySelector('.empty')?.remove();
  thread.append(userMessage(text, pending.map((p) => ({ name: p.file.name, kind: kindOf(p.file), url: p.previewUrl }))));
  const reply = assistantMessage();
  const status = el('div', { className: 'status', textContent: pending.length ? 'Procesando archivos…' : 'Pensando…' });
  reply.root.append(status);
  thread.append(reply.root);
  scrollToBottom(true);

  input.value = '';
  autoGrow();
  state.pending = [];
  renderPending();

  const fail = (message, restore) => {
    status.hidden = true;
    reply.root.append(el('div', { className: 'msg-error', textContent: message }));
    if (restore) { // el mensaje no llegó a guardarse: se devuelve al cuadro de texto
      input.value = text;
      autoGrow();
      state.pending = pending;
      renderPending();
    }
  };

  let conversationId = state.currentId;
  let fullText = '';
  let frame = null;
  const paint = () => {
    frame = null;
    reply.body.innerHTML = renderMarkdown(fullText);
    scrollToBottom();
  };

  try {
    if (!conversationId) {
      conversationId = (await api('/conversations', { method: 'POST' })).conversation.id;
      state.currentId = conversationId;
      history.replaceState(null, '', `#${conversationId}`);
    }

    const form = new FormData();
    form.append('text', text);
    for (const p of pending) form.append('files', p.file, p.file.name);

    const res = await fetch(`/api/conversations/${conversationId}/messages`, {
      method: 'POST', body: form, signal: controller.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) return showAuth();
      return fail(data.error || 'No se pudo enviar el mensaje.', true);
    }

    const handle = (event) => {
      if (event.type === 'start') {
        $('#chat-title').textContent = event.title;
        status.textContent = 'Pensando…';
        refreshConversations().catch(() => {});
      } else if (event.type === 'status') {
        status.textContent = event.text;
        status.hidden = false;
        scrollToBottom();
      } else if (event.type === 'reset') {
        fullText = '';
        frame ??= requestAnimationFrame(paint);
      } else if (event.type === 'delta') {
        if (event.text.trim()) status.hidden = true;
        fullText += event.text;
        frame ??= requestAnimationFrame(paint);
      } else if (event.type === 'done') {
        status.hidden = true;
        reply.finish(event);
        addUsage(event.usage);
        scrollToBottom();
      } else if (event.type === 'notice') {
        reply.root.append(el('div', { className: 'msg-notice', textContent: event.text }));
      } else if (event.type === 'error') {
        fail(event.error, false);
      }
    };

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        if (line.trim()) handle(JSON.parse(line));
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      if (!fullText) reply.root.append(el('div', { className: 'msg-notice', textContent: 'Respuesta detenida.' }));
    } else {
      fail('Se perdió la conexión con el servidor.', false);
    }
  } finally {
    status.remove();
    if (frame) cancelAnimationFrame(frame);
    paint();
    if (state.streaming === controller) setStreaming(null);
    refreshConversations().catch(() => {});
    input.focus();
  }
});

/* ---------- Inicio ---------- */

(async () => {
  const [{ registrationCodeRequired }, { user }] = await Promise.all([api('/auth/config'), api('/auth/me')]);
  state.codeRequired = registrationCodeRequired;
  if (user) await enterApp(user);
  else showAuth();
})();
