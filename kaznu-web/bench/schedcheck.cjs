// Сколько ждать экран «Расписание» при повторном открытии приложения: node schedcheck.cjs <url>
const { spawn } = require('child_process'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const port = 9600 + Math.floor(Math.random() * 90);
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, '--user-data-dir=' + path.join(process.env.TEMP, 'edgesch-' + Date.now()), 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { await sleep(200); try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result.value;
  await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 1) });
  await send('Page.navigate', { url: BASE + '/blank.html' }); await sleep(400);
  await ev(`localStorage.clear(); localStorage.setItem('settings', JSON.stringify({ termsAccepted: true, notify: false })); true`);
  await send('Page.navigate', { url: BASE + '/' }); await sleep(6000);
  const res = [];
  for (let i = 0; i < 5; i++) {
    await send('Page.navigate', { url: BASE + '/' }); await sleep(Number(process.env.WAIT || 2500));
    res.push(await ev(`new Promise((ok) => { const t0 = performance.now(); document.querySelector('[data-tab="schedule"]').click();
      const f = () => document.querySelector('.dbar') ? ok(Math.round(performance.now() - t0)) : requestAnimationFrame(f); f(); })`));
  }
  console.log('расписание, мс:', res.join(' '));
  ws.close(); p.kill();
})().catch((e) => { console.error(e); process.exit(1); });
