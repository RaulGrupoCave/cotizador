import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { UPLOAD_DIR } from './db.js';

// La API acepta imágenes de hasta 5 MB ya codificadas en base64 (~3,75 MB en disco).
const MAX_IMAGE_BYTES = 3_700_000;
const MAX_PPTX_IMAGES = 20;
const MIN_PPTX_IMAGE_BYTES = 3_000; // por debajo suelen ser viñetas e iconos decorativos
const MAX_PPTX_UNZIPPED = 300 * 1024 * 1024;

export class UploadError extends Error {}

function sniff(buf) {
  const hex = buf.subarray(0, 12).toString('hex');
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('89504e470d0a1a0a')) return 'image/png';
  if (hex.startsWith('47494638')) return 'image/gif';
  if (hex.startsWith('52494646') && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (hex.startsWith('25504446')) return 'application/pdf';
  if (hex.startsWith('504b0304')) return 'zip';
  if (hex.startsWith('d0cf11e0')) return 'ole'; // formatos antiguos de Office (.ppt, .doc, .xls)
  return null;
}

const decodeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

function parseRels(xml, baseDir) {
  const rels = [];
  for (const m of xml.matchAll(/<Relationship\b([^>]*)>/g)) {
    const attr = (name) => m[1].match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    if (attr('TargetMode') === 'External') continue;
    const target = decodeXml(attr('Target') || '');
    if (!target) continue;
    rels.push({
      id: attr('Id'),
      type: (attr('Type') || '').split('/').pop(),
      path: target.startsWith('/') ? target.slice(1) : path.posix.join(baseDir, target),
    });
  }
  return rels;
}

function slideText(xml) {
  const paragraphs = [];
  for (const p of xml.matchAll(/<a:p(?:\s[^>/]*)?>([\s\S]*?)<\/a:p>/g)) {
    const text = [...p[1].matchAll(/<a:t(?:\s[^>/]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g)]
      .map((t) => (t[1] !== undefined ? decodeXml(t[1]) : '\n'))
      .join('')
      .trim();
    if (text) paragraphs.push(text);
  }
  return paragraphs.join('\n');
}

const relsPathFor = (partPath) =>
  path.posix.join(path.posix.dirname(partPath), '_rels', `${path.posix.basename(partPath)}.rels`);

/**
 * Convierte un .pptx en una lista ordenada de partes de texto e imágenes
 * (diapositiva a diapositiva) lista para enviarse a Claude.
 */
async function extractPptx(buffer, mediaDir, mediaRel) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new UploadError('El archivo .pptx está dañado o no se puede abrir.');
  }
  const read = (p) => zip.file(p)?.async('string');

  const presXml = await read('ppt/presentation.xml');
  if (!presXml) throw new UploadError('El archivo no es una presentación de PowerPoint (.pptx).');

  let unzipped = 0;
  zip.forEach((_, f) => { unzipped += f._data?.uncompressedSize || 0; });
  if (unzipped > MAX_PPTX_UNZIPPED) throw new UploadError('La presentación es demasiado grande.');

  // Orden real de las diapositivas según presentation.xml.
  const presRels = parseRels((await read('ppt/_rels/presentation.xml.rels')) || '', 'ppt');
  let slidePaths = [...presXml.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)]
    .map((m) => presRels.find((r) => r.id === m[1])?.path)
    .filter((p) => p && zip.file(p));
  if (slidePaths.length === 0) {
    const num = (p) => Number(p.match(/(\d+)\.xml$/)[1]);
    slidePaths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => num(a) - num(b));
  }

  const parts = [];
  const pushText = (text) => {
    const last = parts[parts.length - 1];
    if (last?.type === 'text') last.text += text;
    else parts.push({ type: 'text', text });
  };

  const seenMedia = new Set();
  let imageCount = 0;
  let skipped = 0;

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const rels = parseRels((await read(relsPathFor(slidePath))) || '', path.posix.dirname(slidePath));
    const body = slideText(await read(slidePath));

    pushText(`\n--- Diapositiva ${i + 1} ---\n${body || '(sin texto)'}\n`);

    const notesPath = rels.find((r) => r.type === 'notesSlide')?.path;
    const notes = notesPath && zip.file(notesPath) ? slideText(await read(notesPath)) : '';
    if (notes) pushText(`[Notas del orador]\n${notes}\n`);

    for (const rel of rels.filter((r) => r.type === 'image')) {
      if (seenMedia.has(rel.path)) continue;
      seenMedia.add(rel.path);
      const file = zip.file(rel.path);
      if (!file) continue;
      const data = await file.async('nodebuffer');
      if (data.length < MIN_PPTX_IMAGE_BYTES) continue;
      const mime = sniff(data);
      if (!mime?.startsWith('image/') || data.length > MAX_IMAGE_BYTES || imageCount >= MAX_PPTX_IMAGES) {
        skipped++;
        pushText(`[Imagen de la diapositiva ${i + 1} no incluida]\n`);
        continue;
      }
      fs.mkdirSync(mediaDir, { recursive: true });
      const name = `${imageCount}.${mime.split('/')[1]}`;
      fs.writeFileSync(path.join(mediaDir, name), data);
      pushText(`[Imagen de la diapositiva ${i + 1}:]\n`);
      parts.push({ type: 'image', path: path.posix.join(mediaRel, name), mime });
      imageCount++;
    }
  }

  let note = `${slidePaths.length} diapositiva${slidePaths.length === 1 ? '' : 's'}`;
  if (imageCount) note += `, ${imageCount} imagen${imageCount === 1 ? '' : 'es'}`;
  if (skipped) {
    note += `. ${skipped} imagen${skipped === 1 ? '' : 'es'} sin incluir (formato no compatible, más de 3,7 MB o límite de ${MAX_PPTX_IMAGES} por presentación)`;
  }
  return { parts, note, slides: slidePaths.length };
}

/**
 * Valida un archivo subido, lo guarda en disco y devuelve los datos del adjunto.
 * `file` es un archivo de multer en memoria.
 */
export async function saveUpload(file, userId) {
  // multer decodifica los nombres como latin1.
  const filename = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8')).slice(0, 200);
  const buf = file.buffer;
  const type = sniff(buf);
  const id = crypto.randomUUID();
  const userRel = String(userId);
  fs.mkdirSync(path.join(UPLOAD_DIR, userRel), { recursive: true });

  const base = { id, filename, size: buf.length, parts_json: null, note: null };

  if (type?.startsWith('image/')) {
    if (buf.length > MAX_IMAGE_BYTES) {
      throw new UploadError(`"${filename}" pesa más de 3,7 MB. Reduce la imagen e inténtalo de nuevo.`);
    }
    const rel = path.posix.join(userRel, `${id}.${type.split('/')[1]}`);
    fs.writeFileSync(path.join(UPLOAD_DIR, rel), buf);
    return { ...base, kind: 'image', mime: type, path: rel };
  }

  if (type === 'application/pdf') {
    const rel = path.posix.join(userRel, `${id}.pdf`);
    fs.writeFileSync(path.join(UPLOAD_DIR, rel), buf);
    return { ...base, kind: 'pdf', mime: type, path: rel };
  }

  if (type === 'zip') {
    const mediaRel = path.posix.join(userRel, `${id}_media`);
    const { parts, note } = await extractPptx(buf, path.join(UPLOAD_DIR, mediaRel), mediaRel);
    const rel = path.posix.join(userRel, `${id}.pptx`);
    fs.writeFileSync(path.join(UPLOAD_DIR, rel), buf);
    return {
      ...base,
      kind: 'pptx',
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      path: rel,
      parts_json: JSON.stringify(parts),
      note,
    };
  }

  if (type === 'ole') {
    throw new UploadError(
      `"${filename}" está en el formato antiguo de PowerPoint (.ppt). Ábrelo en PowerPoint, guárdalo como .pptx y súbelo de nuevo.`,
    );
  }

  throw new UploadError(`"${filename}" no es un tipo de archivo admitido. Sube presentaciones .pptx, imágenes (JPG, PNG, GIF, WebP) o PDF.`);
}

/** Guarda en disco un archivo creado por Claude y devuelve los datos del adjunto. */
export function saveGenerated(buffer, rawName, mime, userId) {
  const filename = path.basename(String(rawName || 'archivo').replace(/\\/g, '/')).slice(0, 200) || 'archivo';
  const ext = (path.extname(filename).match(/^\.[a-z0-9]{1,8}$/i)?.[0] || '').toLowerCase();
  const sniffed = sniff(buffer);
  const kind = sniffed?.startsWith('image/') ? 'image'
    : sniffed === 'application/pdf' ? 'pdf'
      : ext === '.pptx' ? 'pptx' : 'file';
  const id = crypto.randomUUID();
  const userRel = String(userId);
  fs.mkdirSync(path.join(UPLOAD_DIR, userRel), { recursive: true });
  const rel = path.posix.join(userRel, `${id}${ext}`);
  fs.writeFileSync(path.join(UPLOAD_DIR, rel), buffer);
  return {
    id, filename, kind, size: buffer.length, path: rel, parts_json: null, note: null,
    mime: kind === 'image' || kind === 'pdf' ? sniffed : (mime || 'application/octet-stream'),
  };
}

export const readAttachment = (att) => fs.readFileSync(path.join(UPLOAD_DIR, att.path));

export function deleteAttachmentFiles(att) {
  fs.rmSync(path.join(UPLOAD_DIR, att.path), { force: true });
  if (att.kind === 'pptx' && !att.generated) {
    fs.rmSync(path.join(UPLOAD_DIR, att.path.replace(/\.pptx$/, '_media')), { recursive: true, force: true });
  }
}

const readBase64 = (rel) => fs.readFileSync(path.join(UPLOAD_DIR, rel)).toString('base64');

/** Bloques de contenido de la API de Claude para un adjunto. Debe ser determinista (caché de prompts). */
export function attachmentBlocks(att) {
  if (att.kind === 'image') {
    return [{ type: 'image', source: { type: 'base64', media_type: att.mime, data: readBase64(att.path) } }];
  }
  if (att.kind === 'pdf') {
    return [{
      type: 'document',
      title: att.filename,
      source: { type: 'base64', media_type: 'application/pdf', data: readBase64(att.path) },
    }];
  }
  const blocks = [{ type: 'text', text: `Presentación adjunta: "${att.filename}" (${att.note})\n` }];
  for (const part of JSON.parse(att.parts_json)) {
    if (part.type === 'image') {
      blocks.push({ type: 'image', source: { type: 'base64', media_type: part.mime, data: readBase64(part.path) } });
    } else if (blocks[blocks.length - 1].type === 'text') {
      blocks[blocks.length - 1].text += part.text;
    } else {
      blocks.push({ type: 'text', text: part.text });
    }
  }
  const end = `\n--- Fin de "${att.filename}" ---\n`;
  if (blocks[blocks.length - 1].type === 'text') blocks[blocks.length - 1].text += end;
  else blocks.push({ type: 'text', text: end });
  return blocks;
}
