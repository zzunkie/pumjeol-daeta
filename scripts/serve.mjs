import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'dist');
const port = Number(process.env.PORT ?? 4173);
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  let file = path.join(root, decodeURIComponent(pathname));
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  const send = (status, name, body) => response.writeHead(status, { 'content-type': `${TYPES[path.extname(name)] ?? 'application/octet-stream'}; charset=utf-8` }).end(body);
  if (!file.startsWith(root)) return send(403, '403.txt', '');
  try {
    return send(200, file, await readFile(file));
  } catch {
    return send(404, '404.html', await readFile(path.join(root, '404.html')).catch(() => '404'));
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
