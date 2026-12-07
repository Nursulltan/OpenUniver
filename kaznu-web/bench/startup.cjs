// Где тратится время при запуске: node startup.cjs <url> — профиль процессора (CPU ×4 медленнее),
// самые тяжёлые функции и время этапов (разбор HTML, скрипты, стили, раскладка).
const { spawn } = require('child_process'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const port = 9800 + Math.floor(Math.random() * 100);
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, '--user-data-dir=' + path.join(process.env.TEMP, 'edgeprof-' + Date.now()), 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { await sleep(200); try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result.value;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 4) });
  await send('Page.navigate', { url: BASE + '/blank.html' }); await sleep(400);
  await ev(`localStorage.clear(); localStorage.setItem('settings', JSON.stringify({ termsAccepted: true, notify: false })); true`);
  await send('Page.navigate', { url: BASE + '/' }); await sleep(9000); // первый запуск — всё скачать
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 });
  await send('Performance.enable');
  const m0 = Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((x) => [x.name, x.value]));
  await send('Page.enable'); await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__T = { lt: [] }; new PerformanceObserver((l) => l.getEntries().forEach((e) => __T.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); new MutationObserver(() => { const n = performance.now() | 0; if (!__T.hero && document.querySelector('.hero .name')) __T.hero = n; if (!__T.last && document.querySelector('#last .file')) __T.last = n; if (!__T.shell && document.querySelector('.pages')) __T.shell = n; }).observe(document, { childList: true, subtree: true });` });
  await send('Profiler.start');
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(3000);
  const prof = (await send('Profiler.stop')).result.profile;
  const m1 = Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((x) => [x.name, x.value]));
  const nav = await ev(`(() => { const n = performance.getEntriesByType('navigation')[0]; return { resp: Math.round(n.responseEnd), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), ...__T, res: performance.getEntriesByType('resource').map((r) => [r.name.split('/').pop(), Math.round(r.startTime), Math.round(r.responseEnd)]) }; })()`);
  // время по функциям (self time)
  const self = new Map(); const byId = new Map(prof.nodes.map((n) => [n.id, n]));
  const dt = prof.timeDeltas; prof.samples.forEach((s, i) => { const n = byId.get(s); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `${v.toFixed(0).padStart(6)} мс  ${k}`);
  const d = (k) => ((m1[k] - (m0[k] || 0)) * 1000).toFixed(0);
  console.log(JSON.stringify(nav), `скрипты ${d('ScriptDuration')} мс, стили ${d('RecalcStyleDuration')} мс, раскладка ${d('LayoutDuration')} мс, всего задач ${d('TaskDuration')} мс`);
  console.log(top.join('\n'));
  ws.close(); p.kill();
})().catch((e) => { console.error(e); process.exit(1); });
