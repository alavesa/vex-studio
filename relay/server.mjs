#!/usr/bin/env node
/**
 * Vex Studio relay — optional, tiny bundle host.
 *
 *   POST /upload            raw zip body (or multipart/form-data with a "file" part) → { id, url, sha256, size }
 *   GET  /b/<id>.zip        the stored bundle
 *   GET  /health            { ok: true }
 *
 * Env: PORT (8787), DATA_DIR (./data), PUBLIC_URL (http://localhost:PORT), MAX_BYTES (26214400 = 25 MB),
 *      RELAY_TOKEN (if set, uploads need "Authorization: Bearer <token>"), TTL_DAYS (0 = keep forever).
 *
 * No dependencies. The core Vex Studio app never requires this server.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const MAX_BYTES = Number(process.env.MAX_BYTES || 25 * 1024 * 1024);
const TOKEN = process.env.RELAY_TOKEN || '';
const TTL_DAYS = Number(process.env.TTL_DAYS || 0);

fs.mkdirSync(DATA_DIR, { recursive: true });

const ID_RE = /^[a-f0-9]{24}$/;

function cors(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'authorization, content-type, x-filename');
}

function json(res, status, body) {
  cors(res);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error(`Body exceeds ${limit} bytes`));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Minimal multipart parser: returns the first part named "file" (or the first part). */
function extractMultipart(body, contentType) {
  const m = /boundary=("?)([^";]+)\1/.exec(contentType);
  if (!m) throw new Error('multipart boundary missing');
  const boundary = Buffer.from(`--${m[2]}`);
  let start = body.indexOf(boundary);
  while (start !== -1) {
    const headerStart = start + boundary.length + 2;
    const headerEnd = body.indexOf('\r\n\r\n', headerStart);
    if (headerEnd === -1) break;
    const headers = body.subarray(headerStart, headerEnd).toString('utf8');
    const next = body.indexOf(boundary, headerEnd);
    const dataEnd = next === -1 ? body.length : next - 2;
    const data = body.subarray(headerEnd + 4, dataEnd);
    if (/name="file"/.test(headers) || next === -1) return data;
    start = next;
  }
  throw new Error('no file part');
}

function sweep() {
  if (!TTL_DAYS) return;
  const cutoff = Date.now() - TTL_DAYS * 86400e3;
  for (const f of fs.readdirSync(DATA_DIR)) {
    const p = path.join(DATA_DIR, f);
    try {
      if (fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p);
    } catch { /* ignore */ }
  }
}
setInterval(sweep, 3600e3).unref();
sweep();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') {
      cors(res);
      res.writeHead(204);
      return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, maxBytes: MAX_BYTES });

    if (req.method === 'POST' && url.pathname === '/upload') {
      if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return json(res, 401, { error: 'unauthorized' });
      const declared = Number(req.headers['content-length'] || 0);
      if (declared > MAX_BYTES) return json(res, 413, { error: `max ${MAX_BYTES} bytes` });
      let body = await readBody(req, MAX_BYTES);
      const ct = String(req.headers['content-type'] || '');
      if (ct.startsWith('multipart/form-data')) body = extractMultipart(body, ct);
      if (body.length < 4 || body[0] !== 0x50 || body[1] !== 0x4b) return json(res, 400, { error: 'not a zip' });
      const sha256 = crypto.createHash('sha256').update(body).digest('hex');
      const id = crypto.randomBytes(12).toString('hex');
      fs.writeFileSync(path.join(DATA_DIR, `${id}.zip`), body);
      return json(res, 201, { id, url: `${PUBLIC_URL}/b/${id}.zip`, sha256, size: body.length });
    }

    const get = /^\/b\/([a-f0-9]+)\.zip$/.exec(url.pathname);
    if (req.method === 'GET' && get) {
      const id = get[1];
      if (!ID_RE.test(id)) return json(res, 400, { error: 'bad id' });
      const file = path.join(DATA_DIR, `${id}.zip`);
      if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' });
      const stat = fs.statSync(file);
      cors(res);
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': stat.size, 'cache-control': 'public, max-age=31536000, immutable' });
      return fs.createReadStream(file).pipe(res);
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    return json(res, 400, { error: String(e.message || e) });
  }
});

server.listen(PORT, () => {
  console.log(`vex relay listening on :${PORT}, public ${PUBLIC_URL}, data ${DATA_DIR}, max ${MAX_BYTES} bytes${TOKEN ? ', token required' : ''}`);
});
