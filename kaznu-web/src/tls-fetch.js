// HTTP-клиент для браузера: шифрование TLS делаем сами, в JavaScript, а наружу байты уходят
// через ретранслятор (WebSocket -> TCP). Ретранслятор видит только зашифрованный поток:
// ключи сессии создаются здесь, в браузере, и никуда не передаются. Сертификат сервера
// проверяется тут же (корни Mozilla + Sectigo R46), поэтому подменить университет посредник не может.
import { makeTLSClient, setCryptoImplementation, loadX509FromPem } from '@reclaimprotocol/tls';
import { webcryptoCrypto } from '@reclaimprotocol/tls/webcrypto';
import SECTIGO_R46 from '../../kaznu-app/android/app/src/main/res/raw/sectigo_r46.pem';

setCryptoImplementation(webcryptoCrypto);
const ROOTS = [loadX509FromPem(SECTIGO_R46)];
export const HOSTS = ['univer.kaznu.kz', 'univerapi.kaznu.kz'];

// Адрес ретранслятора: по умолчанию тот же сайт (/relay), можно переопределить window.RELAY_URL.
const relayUrl = (host) => {
  const base = window.RELAY_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/relay`;
  return `${base}?host=${encodeURIComponent(host)}`;
};

const enc = new TextEncoder();
const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
const quiet = { info() {}, debug() {}, trace() {}, warn() {}, error() {} };

// Растущий буфер байтов
class Buf {
  constructor() { this.a = new Uint8Array(16384); this.n = 0; }
  push(b) {
    if (this.n + b.length > this.a.length) { const x = new Uint8Array(Math.max(this.a.length * 2, this.n + b.length)); x.set(this.a.subarray(0, this.n)); this.a = x; }
    this.a.set(b, this.n); this.n += b.length;
  }
  view() { return this.a.subarray(0, this.n); }
  take(k) { const out = this.a.slice(0, k); this.a.copyWithin(0, k, this.n); this.n -= k; return out; }
  indexOf(seq, from = 0) {
    outer: for (let i = from; i + seq.length <= this.n; i++) { for (let j = 0; j < seq.length; j++) if (this.a[i + j] !== seq[j]) continue outer; return i; }
    return -1;
  }
}
const CRLF2 = [13, 10, 13, 10], CRLF = [13, 10];

// Одно шифрованное соединение с хостом. Запросы по нему идут по очереди (HTTP/1.1 keep-alive).
class Conn {
  constructor(host) {
    this.host = host; this.buf = new Buf(); this.closed = false; this.waiter = null; this.used = Date.now();
    this.ready = new Promise((resolve, reject) => {
      const ws = (this.ws = new WebSocket(relayUrl(host)));
      ws.binaryType = 'arraybuffer';
      const fail = (e) => { this._close(); reject(e); };
      const t = setTimeout(() => fail(new Error('Нет связи с ретранслятором')), 20000);
      this.tls = makeTLSClient({
        host, rootCAs: ROOTS, logger: quiet,
        namedCurves: ['SECP256R1', 'SECP384R1'],
        // все промежуточные сертификаты сервер присылает сам; ходить за ними по http нельзя (браузер запретит)
        fetchCertificateBytes: async () => { throw new Error('AIA недоступен'); },
        write: ({ header, content }) => {
          if (ws.readyState !== 1) return;
          const out = new Uint8Array(header.length + content.length); out.set(header); out.set(content, header.length);
          ws.send(out);
        },
        onHandshake: () => { clearTimeout(t); resolve(); },
        onApplicationData: (p) => { this.buf.push(p); this._wake(); },
        onTlsEnd: (e) => { clearTimeout(t); if (e) reject(e); this._close(); },
      });
      ws.onopen = () => this.tls.startHandshake().catch(fail);
      ws.onmessage = (e) => { try { this.tls.handleReceivedBytes(new Uint8Array(e.data)); } catch (err) { fail(err); } };
      ws.onerror = () => fail(new Error('Нет связи с ретранслятором'));
      ws.onclose = () => { clearTimeout(t); reject(new Error('Ретранслятор закрыл соединение')); this._close(); };
    });
  }
  _close() { if (this.closed) return; this.closed = true; try { this.ws.close(); } catch { /* уже закрыто */ } this._wake(); }
  _wake() { const w = this.waiter; this.waiter = null; w?.(); }
  // ждём новых байтов (или закрытия)
  more(deadline) {
    if (this.closed) return Promise.resolve(false);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this._close(); reject(new Error('Сайт долго не отвечает')); }, Math.max(1, deadline - Date.now()));
      this.waiter = () => { clearTimeout(t); resolve(true); };
    });
  }
  async send(bytes) { await this.tls.write(bytes); }
}

// Пул соединений: до 4 на хост, простаивающие живут 40 секунд.
const pool = new Map();
const MAX = 4, IDLE = 40000;
function slot(host) { if (!pool.has(host)) pool.set(host, { idle: [], busy: 0, queue: [] }); return pool.get(host); }
async function acquire(host) {
  const p = slot(host);
  while (p.idle.length) { const c = p.idle.pop(); if (!c.closed && Date.now() - c.used < IDLE) { p.busy++; return { c, reused: true }; } c._close(); }
  if (p.busy >= MAX) await new Promise((r) => p.queue.push(r));
  p.busy++;
  const c = new Conn(host);
  try { await c.ready; } catch (e) { release(host, c, false); throw e; }
  return { c, reused: false };
}
function release(host, c, keep) {
  const p = slot(host); p.busy--;
  if (keep && !c.closed && c.buf.n === 0) { c.used = Date.now(); p.idle.push(c); } else c._close();
  p.queue.shift()?.();
}
export function closeAll() { for (const p of pool.values()) { p.idle.forEach((c) => c._close()); p.idle = []; } }

async function gunzip(bytes) {
  const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(ds).arrayBuffer());
}

// Читает один HTTP-ответ из соединения.
async function readResponse(c, deadline, method) {
  let end;
  while ((end = c.buf.indexOf(CRLF2)) < 0) if (!(await c.more(deadline))) throw Object.assign(new Error('Соединение закрыто'), { early: c.buf.n === 0 });
  const head = latin1(c.buf.take(end + 4)).split('\r\n');
  const status = Number(head[0].split(' ')[1]);
  const headers = new Map(), cookies = [];
  for (const line of head.slice(1)) {
    const i = line.indexOf(':'); if (i < 1) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === 'set-cookie') cookies.push(v);
    headers.set(k, headers.has(k) ? headers.get(k) + ', ' + v : v);
  }
  let body, keep = !/close/i.test(headers.get('connection') || '');
  if (method === 'HEAD' || status === 204 || status === 304 || (status >= 100 && status < 200)) body = new Uint8Array(0);
  else if (/chunked/i.test(headers.get('transfer-encoding') || '')) {
    const parts = new Buf();
    for (;;) {
      let e; while ((e = c.buf.indexOf(CRLF)) < 0) if (!(await c.more(deadline))) throw new Error('Ответ оборвался');
      const size = parseInt(latin1(c.buf.take(e + 2)), 16);
      if (!(size >= 0)) throw new Error('Битый ответ сайта');
      if (size === 0) {
        // необязательные trailer-строки, затем пустая строка
        for (;;) {
          let t; while ((t = c.buf.indexOf(CRLF)) < 0) if (!(await c.more(deadline))) break;
          if (t < 0) { keep = false; break; }
          c.buf.take(t + 2);
          if (t === 0) break;
        }
        break;
      }
      while (c.buf.n < size + 2) if (!(await c.more(deadline))) throw new Error('Ответ оборвался');
      parts.push(c.buf.take(size)); c.buf.take(2);
    }
    body = parts.view().slice();
  } else if (headers.has('content-length')) {
    const len = Number(headers.get('content-length'));
    while (c.buf.n < len) if (!(await c.more(deadline))) throw new Error('Ответ оборвался');
    body = c.buf.take(len);
  } else {
    while (await c.more(deadline)); // до закрытия соединения
    body = c.buf.take(c.buf.n); keep = false;
  }
  if (/gzip/i.test(headers.get('content-encoding') || '')) body = await gunzip(body);
  return { status, headers, cookies, body, keep };
}

// Один HTTP-запрос без перенаправлений. url — только на хосты университета.
export async function rawRequest(url, { method = 'GET', headers = {}, body, timeout = 60000 } = {}) {
  if (!globalThis.crypto?.subtle) throw new Error('Браузер запретил шифрование: откройте сайт по адресу https://');
  const u = new URL(url);
  if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) throw new Error('Запрещённый адрес: ' + u.hostname);
  const data = body == null ? null : typeof body === 'string' ? enc.encode(body) : body;
  const h = { host: u.hostname, accept: '*/*', 'accept-language': 'ru,kk;q=0.9,en;q=0.8', connection: 'keep-alive', ...headers };
  if (typeof DecompressionStream !== 'undefined') h['accept-encoding'] = 'gzip'; else h['accept-encoding'] = 'identity';
  if (data || /^(POST|PUT|PATCH)$/.test(method)) h['content-length'] = String(data?.length || 0);
  const head = `${method} ${u.pathname}${u.search} HTTP/1.1\r\n` + Object.entries(h).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${String(v).replace(/[\r\n]/g, '')}`).join('\r\n') + '\r\n\r\n';
  const bytes = enc.encode(head);
  const msg = data ? new Uint8Array(bytes.length + data.length) : bytes;
  if (data) { msg.set(bytes); msg.set(data, bytes.length); }
  for (let attempt = 0; ; attempt++) {
    const { c, reused } = await acquire(u.hostname);
    const deadline = Date.now() + timeout;
    try {
      await c.send(msg);
      const res = await readResponse(c, deadline, method);
      release(u.hostname, c, res.keep);
      return res;
    } catch (e) {
      release(u.hostname, c, false);
      // старое соединение сервер успел закрыть, пока оно простаивало — повторяем на новом
      if (reused && e.early && attempt === 0) continue;
      throw e;
    }
  }
}
