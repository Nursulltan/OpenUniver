// Проверка снимка главной: node snapcheck.cjs <url>
// A — обычный запуск: снимок виден; B — блокировка кодом: снимок НЕ должен появиться ни на миг;
// C — после выхода из аккаунта снимка нет.
const { spawn } = require('child_process'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const port = 9700 + Math.floor(Math.random() * 90);
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, '--user-data-dir=' + path.join(process.env.TEMP, 'edgesnap-' + Date.now()), 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { await sleep(200); try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result.value;
  await send('Page.enable');
  // помечаем каждый узел снимка: если хоть раз появится в документе — запишем
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__seen = false; new MutationObserver(() => { if (document.querySelector('[data-snapmark]')) window.__seen = true; }).observe(document, { childList: true, subtree: true });` });
  await send('Page.navigate', { url: BASE + '/blank.html' }); await sleep(400);
  await ev(`localStorage.clear(); localStorage.setItem('settings', JSON.stringify({ termsAccepted: true, notify: false })); true`);
  await send('Page.navigate', { url: BASE + '/' }); await sleep(5000);
  const saved = await ev(`!!localStorage.getItem('pc:snap')`);
  await ev(`(() => { const s = JSON.parse(localStorage.getItem('pc:snap')); s.html = s.html.replace('<section', '<section data-snapmark'); localStorage.setItem('pc:snap', JSON.stringify(s)); return true })()`);
  const run = async () => { await send('Page.navigate', { url: BASE + '/' }); await sleep(1500); return ev('window.__seen'); };
  const A = await run();
  await ev(`(() => { const s = JSON.parse(localStorage.getItem('settings')); s.lock = { type: 'pin4', bio: false, delay: 0 }; localStorage.setItem('settings', JSON.stringify(s)); localStorage.setItem('lock:secret', JSON.stringify({ type: 'pin4', salt: 'x', hash: 'y' })); return true })()`);
  const B = await run();
  const lockShown = await ev(`!!document.querySelector('.lk, [class*="lock"]')`);
  await ev(`(() => { localStorage.removeItem('lock:secret'); const s = JSON.parse(localStorage.getItem('settings')); delete s.lock; localStorage.setItem('settings', JSON.stringify(s)); return true })()`);
  // выход: тот же код, что у кнопки «Выйти» — удаляет всё с префиксом pc:
  await ev(`(async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); clearCache(); Object.keys(localStorage).filter((k) => k.startsWith('pc:')).forEach((k) => localStorage.removeItem(k)); return true })()`);
  const C = await run();
  console.log(JSON.stringify({ снимокСохранён: saved, A_обычныйЗапуск_виден: A, B_сБлокировкой_виден: B, B_экранКодаПоказан: lockShown, C_послеВыхода_виден: C }));
  ws.close(); p.kill();
})().catch((e) => { console.error(e); process.exit(1); });
