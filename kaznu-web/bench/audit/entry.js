// Аудит запросов: настоящий univer.mjs в открытой вкладке univer.kaznu.kz (сессия браузера).
// Возвращает только адреса, число запросов и время — без содержимого страниц.
import { Univer } from '../../../kaznu-test/univer.mjs';
const log = [];
async function transport(url, { method = 'GET', headers = {}, body, binary } = {}) {
  const u = new URL(url), t0 = performance.now();
  const h = {}; if (body) h['content-type'] = 'application/x-www-form-urlencoded';
  for (const [k, v] of Object.entries(headers)) if (/^x-/i.test(k)) h[k] = v;
  const r = await fetch(u.pathname + u.search, { method, headers: h, body, credentials: 'include' });
  const buf = binary ? await r.arrayBuffer() : null; const txt = binary ? '' : await r.text();
  log.push({ at: Math.round(t0), path: u.pathname, method, ms: Math.round(performance.now() - t0), kb: Math.round((buf ? buf.byteLength : txt.length) / 1024), tag: window.__tag });
  return { status: r.status, ok: r.ok, url: r.url, headers: { get: (k) => r.headers.get(k) }, text: async () => txt, base64: async () => '' };
}
window.__audit = { log, make(lang) { const u = new Univer({ transport }); u.loggedIn = true; u.lang = lang || null; return u; } };
