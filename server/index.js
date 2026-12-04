import './env.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { authRouter, requireAuth, sameOrigin } from './auth.js';
import { chatRouter } from './chat.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();

app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use('/api', sameOrigin);
app.use('/api/auth', authRouter);
app.use('/api', requireAuth, chatRouter);

// Librerías del navegador servidas desde node_modules.
app.get('/vendor/marked.js', (req, res) => res.sendFile(path.join(root, 'node_modules/marked/lib/marked.umd.js')));
app.get('/vendor/purify.js', (req, res) => res.sendFile(path.join(root, 'node_modules/dompurify/dist/purify.min.js')));
app.use(express.static(path.join(root, 'public')));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'Cada archivo puede pesar como máximo 50 MB.'
      : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
        ? 'Puedes adjuntar hasta 10 archivos por mensaje.'
        : 'No se pudo procesar el archivo.';
    return res.status(400).json({ error: message });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Solicitud no válida.' });
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Cotizador IA en http://localhost:${port}`);
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('Aviso: ANTHROPIC_API_KEY no está definida. Copia .env.example a .env y añade tu clave.');
  }
});
