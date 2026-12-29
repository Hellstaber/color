import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./public', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || 'localhost'; // set HOST=0.0.0.0 when deploying
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  const fail = (code, text) => res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text);
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Method not allowed');

  let path;
  try { path = decodeURIComponent(req.url.split('?')[0]); } catch { return fail(400, 'Bad request'); }
  if (path.includes('\0')) return fail(400, 'Bad request');
  if (path.endsWith('/')) path += 'index.html';

  // Never serve anything outside public/.
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT + sep)) return fail(404, 'Not found');

  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(err.code)) return fail(404, 'Not found');
    console.error(err);
    fail(500, 'Server error');
  }
});

server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: PORT=${PORT + 1} npm start` : err);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`Iris is running at http://localhost:${PORT}`));
