// Веб-версия «сервера внутри приложения» (для iPhone и любых браузеров): те же маршруты /api/...,
// что в Android-сборке (kaznu-app/src/backend.js), но вместо нативных плагинов — возможности браузера.
// Запросы к университету шифруются здесь же (tls-fetch.js); ретранслятор видит только шифр.
import { Univer, UniverError } from '../../kaznu-test/univer.mjs';
import { rawRequest, closeAll } from './tls-fetch.js';

// ---------- куки: своя банка на каждый хост (как системные куки Android) ----------
const JAR_KEY = 'web:jar';
let jars = (() => { try { return JSON.parse(localStorage.getItem(JAR_KEY) || '{}'); } catch { return {}; } })();
const saveJars = () => { try { localStorage.setItem(JAR_KEY, JSON.stringify(jars)); } catch { /* нет места */ } };
function storeCookies(host, list) {
  if (!list.length) return;
  const jar = (jars[host] ??= {});
  for (const c of list) {
    const [kv, ...attrs] = c.split(';');
    const i = kv.indexOf('='); if (i < 1) continue;
    const name = kv.slice(0, i).trim(), value = kv.slice(i + 1).trim();
    const gone = !value || attrs.some((a) => { const [k, v] = a.split('='); const key = k.trim().toLowerCase();
      return (key === 'max-age' && Number(v) <= 0) || (key === 'expires' && Date.parse(v) < Date.now()); });
    if (gone) delete jar[name]; else jar[name] = value;
  }
  saveJars();
}
const cookieHeader = (host) => Object.entries(jars[host] || {}).map(([k, v]) => `${k}=${v}`).join('; ');
const clearJar = (host) => { if (host) delete jars[host]; else jars = {}; saveJars(); };

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };
const utf8 = new TextDecoder();

// transport для Univer/MobileApi: как CapacitorHttp — сам ходит по перенаправлениям и хранит куки
async function transport(url, { method = 'GET', headers = {}, body, timeout, noRedirect } = {}) {
  let u = new URL(url), m = method, data = body;
  for (let hop = 0; hop < 8; hop++) {
    const h = { ...headers, cookie: cookieHeader(u.hostname) || undefined };
    if (data != null) h['content-type'] ??= 'application/x-www-form-urlencoded';
    if (hop) { delete h['content-type']; delete h.origin; }
    const r = await rawRequest(u.href, { method: m, headers: h, body: data, timeout: timeout ?? 60000 });
    storeCookies(u.hostname, r.cookies);
    const loc = r.headers.get('location');
    if (!noRedirect && r.status >= 300 && r.status < 400 && loc) {
      u = new URL(loc, u);
      if (![307, 308].includes(r.status)) { m = 'GET'; data = undefined; }
      continue;
    }
    return {
      status: r.status, ok: r.status >= 200 && r.status < 300, url: u.href,
      headers: { get: (k) => r.headers.get(k.toLowerCase()) ?? null },
      text: async () => utf8.decode(r.body),
      base64: async () => b64(r.body),
      bytes: r.body,
    };
  }
  throw new UniverError('network', 'Слишком много перенаправлений');
}

const univer = new Univer({ transport, clearCookies: async () => clearJar('univer.kaznu.kz') });
const settingsLang = () => { try { return JSON.parse(localStorage.getItem('settings') || '{}').lang || 'ru'; } catch { return 'ru'; } };
const settingsNow = () => { try { return { notify: true, ...JSON.parse(localStorage.getItem('settings') || '{}') }; } catch { return { notify: true }; } };

// ---------- логин и пароль: только в этом браузере (на iPhone — в хранилище установленного приложения) ----------
const CREDS = 'web:creds', LAST = 'web:lastCreds';
const getJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const ready = (async () => {
  if (!crypto?.subtle) console.warn('Нет WebCrypto: откройте сайт по https');
  const creds = getJson(CREDS);
  if (creds?.login) { univer.creds = creds; univer.loggedIn = true; if (jars['univerapi.kaznu.kz']) univer.mobile.resume(); }
  univer.lang = settingsLang();
})();

// ---------- скачанные файлы: IndexedDB браузера ----------
const DL_KEY = 'downloads';
const downloads = () => JSON.parse(localStorage.getItem(DL_KEY) || '{}');
const saveDownloads = (d) => localStorage.setItem(DL_KEY, JSON.stringify(d));
const MIME = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', zip: 'application/zip', rar: 'application/x-rar-compressed' };
const ext = (name) => (String(name).match(/\.(\w+)$/)?.[1] || '').toLowerCase();
const safeName = (s) => String(s).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || 'file';
let dbP;
const db = () => (dbP ??= new Promise((resolve, reject) => {
  const r = indexedDB.open('open-univer', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
}));
const idb = async (mode, fn) => { const d = await db(); return new Promise((resolve, reject) => { const tx = d.transaction('files', mode); const q = fn(tx.objectStore('files')); tx.oncomplete = () => resolve(q?.result); tx.onerror = () => reject(tx.error); }); };
const fileGet = (id) => idb('readonly', (s) => s.get(id));
const filePut = (id, blob) => idb('readwrite', (s) => s.put(blob, id));
const fileDel = (id) => idb('readwrite', (s) => s.delete(id));

const routes = {
  'POST /api/login': async ({ login, password, lang }) => {
    if (!login || !password) throw new UniverError('input', 'Введите логин и пароль');
    if (lang) univer.lang = lang;
    await univer.login(login, password);
    localStorage.setItem(CREDS, JSON.stringify({ login, password }));
    localStorage.setItem(LAST, JSON.stringify({ login, password }));
    if (localStorage.getItem(SEEN_FOR) !== login) { localStorage.removeItem(SEEN_KEY); localStorage.setItem(SEEN_FOR, login); }
    checkMarks().catch(() => {});
    return univer.profile();
  },
  'POST /api/logout': async () => { univer.logout(); localStorage.removeItem(CREDS); localStorage.removeItem(LAST); localStorage.removeItem(SEEN_KEY); clearJar(); closeAll(); return { ok: true }; },
  'GET /api/status': () => ({ loggedIn: !!univer.loggedIn }),
  'GET /api/saved': () => getJson(LAST) || {},
  'POST /api/lang': async ({ lang }) => { await univer.setLang(lang); return { ok: true }; },
  'GET /api/profile': () => univer.profile(),
  'GET /api/schedule': () => univer.schedule(),
  'GET /api/card': () => univer.studentCard(),
  'GET /api/accounts': () => univer.accounts(),
  'GET /api/week': () => univer.academicWeek(),
  'GET /api/maxes': () => univer.maxPoints(),
  'POST /api/fresh': () => { univer.forget(); return { ok: true }; },
  'GET /api/exams': () => univer.exams(),
  'GET /api/grades': () => univer.grades(),
  'GET /api/umkd': () => univer.umkdSubjects(),
  'GET /api/session': () => univer.session(),
  'GET /api/teachers': () => univer.teachers(),
  'GET /api/distance': () => univer.distanceSubjects(),
  'GET /api/eservices': () => univer.eservices(),
  'GET /api/debts': () => univer.debts(),
  'GET /api/umkd/folder': (_, q) => univer.umkdFolder(q.id ?? '', q.year ?? '', q.term ?? ''),
  'GET /api/distance/tasks': (_, q) => univer.distanceTasks(q.sid ?? '', q.year ?? '', q.term ?? ''),
  'GET /api/distance/task': (_, q) => univer.distanceTask(q.id ?? '', q.acpos ?? '', q.sid ?? '', q.year ?? '', q.term ?? '', q.week ?? ''),
  'GET /api/surveys': () => univer.surveys(),
  'GET /api/survey': (_, q) => univer.surveyForm(q.sid ?? '', q.item ?? ''),
  'POST /api/survey': ({ sid, item, answers }) => univer.surveySubmit(String(sid), String(item), answers || {}),
  'GET /api/downloads': () => Object.values(downloads()).sort((a, b) => b.savedAt - a.savedAt),
  'POST /api/download': async ({ href, id, subject, group, name: shownName }) => {
    if (!/^\w+$/.test(String(id))) throw new UniverError('input', 'Неверный id файла');
    window.dispatchEvent(new CustomEvent('dlprogress', { detail: { id, pct: 5 } }));
    const { res } = await univer.file(href); // сам проверит ссылку и войдёт заново, если сессия истекла
    const bytes = res.bytes;
    if (/text\/html/.test(res.headers.get('content-type') ?? '')) throw new UniverError('session_expired', 'Сессия истекла');
    let name = safeName(shownName || 'file');
    if (!ext(name)) {
      const head = String.fromCharCode(...bytes.subarray(0, 4));
      const kind = head.startsWith('%PDF') ? 'pdf' : head.startsWith('PK') ? 'docx' : head.startsWith('\xd0\xcf') ? 'doc' : head.startsWith('Rar!') ? 'rar' : '';
      if (kind) name += '.' + kind;
    }
    await filePut(String(id), new Blob([bytes], { type: MIME[ext(name)] || 'application/octet-stream' }));
    const all = downloads();
    all[id] = { id, name, subject, group, size: bytes.length, savedAt: Date.now() };
    saveDownloads(all);
    window.dispatchEvent(new CustomEvent('dlprogress', { detail: { id, pct: 100 } }));
    return all[id];
  },
};

async function api(path, opts = {}) {
  await ready;
  const url = new URL(path, 'https://app.local');
  const method = (opts.method || 'GET').toUpperCase();
  const body = opts.body ? JSON.parse(opts.body) : {};
  try {
    const del = method === 'DELETE' && url.pathname.match(/^\/api\/downloads\/(\w+)$/);
    if (del) {
      const all = downloads();
      await fileDel(del[1]).catch(() => {});
      delete all[del[1]];
      saveDownloads(all);
      return { ok: true };
    }
    const handler = routes[`${method} ${url.pathname}`];
    if (!handler) throw new UniverError('input', 'not found');
    return await handler(body, Object.fromEntries(url.searchParams));
  } catch (e) {
    const err = new Error(e instanceof UniverError ? e.message : 'Не удалось связаться с сайтом: ' + (e.message || e));
    err.code = e instanceof UniverError ? e.code : 'network';
    if (err.code === 'session_expired') { univer.logout(); localStorage.removeItem(CREDS); }
    throw err;
  }
}

// «Открыть» файл: iOS показывает PDF/Office во встроенном просмотрщике, оттуда — «Поделиться» / «Сохранить в Файлы».
async function open(id) {
  const d = downloads()[id];
  const blob = await fileGet(String(id));
  if (!d || !blob) throw new Error('Файл не найден — скачайте его заново');
  const file = new File([blob], d.name, { type: blob.type });
  const url = URL.createObjectURL(file);
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60000);
  if (window.open(url, '_blank')) return;
  // браузер не дал открыть окно не по нажатию — предлагаем нажать ещё раз
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return; }
  location.href = url;
}

function external(href) { window.open(href, '_blank', 'noopener'); }

// ---------- уведомления о новых оценках ----------
// В браузере нет фоновой работы без сервера: проверяем журнал, пока приложение открыто
// (каждые 1–2 минуты и при каждом возвращении в приложение). Уведомления — через service worker
// (на iPhone работают только у приложения, добавленного на экран «Домой», iOS 16.4+).
const SEEN_KEY = 'seenMarks2', SEEN_FOR = 'seenFor';
async function notifyUser(title, body) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (reg) reg.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: title + body });
  else new Notification(title, { body });
}
async function checkMarks() {
  if (!univer.loggedIn) return;
  const jr = await univer.journal(90000, true);
  const now = {};
  jr.subjects.forEach((s, si) => s.parts.forEach((p, pi) => p.blocks.forEach((b) => b.entries.forEach((e) => {
    if (!e.value) return;
    now[[si, pi, b.rk, e.date].join('|')] = { subject: s.name, kind: p.kind, date: e.date, hint: e.hint, value: e.value };
  }))));
  const prev = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null');
  const fresh = prev ? Object.entries(now).filter(([k, v]) => prev[k] !== v.value).map(([, v]) => v) : [];
  localStorage.setItem(SEEN_KEY, JSON.stringify({ ...(prev || {}), ...Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v.value])) }));
  if (!fresh.length || !settingsNow().notify) return;
  for (const m of fresh.slice(0, 10)) await notifyUser(m.subject, `${m.hint || m.kind} · ${/^(н|ж|n)$/i.test(m.value) ? 'пропуск (н)' : m.value + ' балл'} · ${m.date}`);
}
let timer = null;
const loop = async () => {
  clearTimeout(timer);
  if (document.visibilityState === 'visible') { try { await checkMarks(); } catch { /* нет сети — позже */ } }
  timer = setTimeout(loop, 60000 + Math.random() * 60000);
};
async function setNotify(on) {
  clearTimeout(timer); timer = null;
  if (!on) return;
  // разрешение спрашиваем только по нажатию переключателя — Safari иначе откажет
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
  timer = setTimeout(loop, 5000);
}
ready.then(() => { if (settingsNow().notify) timer = setTimeout(loop, 5000); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && settingsNow().notify && univer.loggedIn) setTimeout(loop, 1500);
  if (document.visibilityState === 'hidden') closeAll(); // соединения в фоне iOS всё равно оборвёт
});

// ---------- вход по Face ID / Touch ID: WebAuthn-ключ этого устройства ----------
// Это только «замок» на экране, как BiometricPrompt в Android: ключ создаётся и проверяется
// на самом телефоне, на сервер ничего не отправляется.
const BIO = 'web:bioId';
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const biometric = {
  async available() {
    const ok = !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));
    return { available: ok, enrolled: ok, hardware: ok };
  },
  async authenticate() {
    let id = localStorage.getItem(BIO);
    if (!id) {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: rnd(32), rp: { name: 'Open Univer' },
        user: { id: rnd(16), name: 'Open Univer', displayName: 'Open Univer' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000,
      } });
      localStorage.setItem(BIO, b64(new Uint8Array(cred.rawId)));
      return; // создание ключа уже потребовало Face ID
    }
    await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: fromB64(id) }], userVerification: 'required', timeout: 60000 } });
  },
  secure() { /* в браузере нельзя запретить скриншоты */ },
};

window.Backend = {
  api, open, external, setNotify, biometric,
  haptic(kind) { try { navigator.vibrate?.(kind === 'error' ? [30, 40, 30] : 10); } catch { /* iPhone не умеет */ } },
};
