// Сколько запросов к /api уходит: первый запуск, повторный запуск, обход вкладок. node apicount.cjs <url>
const { spawn } = require('child_process'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const port = 9500 + Math.floor(Math.random() * 90);
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, '--user-data-dir=' + path.join(process.env.TEMP, 'edgecnt-' + Date.now()), 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { await sleep(200); try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map(); const errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result?.value;
  await send('Runtime.enable');
  const stats = async () => { const s = await (await fetch(BASE + '/stats')).json(); await fetch(BASE + '/stats/reset'); delete s['/api/status']; return s; };
  await send('Page.navigate', { url: BASE + '/blank.html' }); await sleep(400);
  await ev(`localStorage.clear(); localStorage.setItem('settings', JSON.stringify({ termsAccepted: true, notify: false })); true`);
  await stats();
  await send('Page.navigate', { url: BASE + '/' }); await sleep(5000);
  const cold = await stats();
  await send('Page.navigate', { url: BASE + '/' }); await sleep(5000);
  const warm = await stats();
  for (const tab of ['schedule', 'grades', 'umkd', 'more', 'home', 'schedule']) { await ev(`document.querySelector('[data-tab="${tab}"]').click(), true`); await sleep(1500); }
  const tabs = await stats();
  console.log(JSON.stringify({ cold, warm, tabs, errors }));
  ws.close(); p.kill();
})().catch((e) => { console.error(e); process.exit(1); });
