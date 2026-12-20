import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || process.argv[2] || 8001);
const files = new Set(['index.html', 'style.css', 'game.js', 'simulation.js']);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(name)) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(join(root, name));
    res.writeHead(200, { 'Content-Type': types[extname(name)], 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(500).end(); }
}).listen(port, '127.0.0.1', () => console.log('2Survival web: http://127.0.0.1:' + port + '/'));
