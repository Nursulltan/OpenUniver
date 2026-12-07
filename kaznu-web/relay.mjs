// Локальный тестовый сервер веб-версии:
//  1) отдаёт файлы сайта из www/;
//  2) /relay?host=… — ретранслятор WebSocket -> TCP:443 только к сайтам университета.
// Ретранслятор просто перекладывает байты. Шифрование TLS делает браузер, поэтому здесь
// не видно ни пароля, ни куки, ни оценок — только зашифрованный поток. Ничего не логируется.
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);
const ROOT = fileURLToPath(new URL('./www/', import.meta.url));
const ALLOWED = new Set(['univer.kaznu.kz', 'univerapi.kaznu.kz']);
const PER_IP = 16; // одновременных соединений с одного адреса
const IDLE = 120000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(normalize(ROOT))) throw new Error('outside');
    if (!(await stat(file)).isFile()) throw new Error('dir');
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] || 'application/octet-stream',
      'cache-control': /sw\.js$|\.html$|\.webmanifest$/.test(file) ? 'no-cache' : 'public, max-age=300',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found');
  }
});

const perIp = new Map();
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  const host = url.searchParams.get('host');
  const ip = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  if (url.pathname !== '/relay' || !ALLOWED.has(host) || (perIp.get(ip) || 0) >= PER_IP) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => {
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    const tcp = net.connect({ host, port: 443 });
    let done = false;
    const end = () => {
      if (done) return; done = true;
      perIp.set(ip, perIp.get(ip) - 1); if (!perIp.get(ip)) perIp.delete(ip);
      tcp.destroy(); try { ws.close(); } catch { /* уже закрыт */ }
    };
    tcp.setTimeout(IDLE, end);
    const pending = [];
    tcp.on('connect', () => { pending.splice(0).forEach((b) => tcp.write(b)); });
    tcp.on('data', (b) => { if (ws.readyState === 1) ws.send(b); });
    tcp.on('error', end); tcp.on('close', end);
    ws.on('message', (b) => { if (tcp.connecting) pending.push(b); else tcp.write(b); });
    ws.on('close', end); ws.on('error', end);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  console.log(`Open Univer (веб) запущен: http://localhost:${PORT}`);
  ips.forEach((a) => console.log(`  в локальной сети: http://${a}:${PORT}`));
});
