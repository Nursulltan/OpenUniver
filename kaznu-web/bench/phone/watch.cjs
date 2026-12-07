// Живая запись запросов приложения на телефоне (USB-отладка, debug-сборка): node watch.cjs <порт CDP> [reload]
// Пишет только: плагин, метод, адрес без домена, статус и время. Тела запросов и ответов не пишет.
const PORT = process.argv[2] || 9333, RELOAD = process.argv[3] === 'reload';
const HOOK = require('fs').readFileSync(__dirname + '/hook.js', 'utf8');
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((x) => x.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true })).result?.result?.value;
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  if (RELOAD) await send('Page.reload'); else await ev(HOOK);
  const T = Date.now(); let seen = 0;
  console.log(`запись идёт (${RELOAD ? 'перезапуск страницы' : 'без перезапуска'})`);
  setInterval(async () => {
    const all = (await ev('JSON.stringify(window.__net||[])').catch(() => null)); if (!all) return;
    const arr = JSON.parse(all);
    if (arr.length < seen) seen = 0; // страница перезапустилась
    // печатаем новые и те, что завершились
    for (let i = 0; i < arr.length; i++) { const e = arr[i]; const k = i + ':' + (e.ms !== undefined); if (watch.has(k)) continue; watch.add(k);
      const st = e.ms === undefined ? '… начат' : `${e.st} за ${e.ms} мс`;
      console.log(`${String(((Date.now() - T) / 1000).toFixed(1)).padStart(6)}с  [@${e.at}мс] ${e.p}.${e.m} ${e.method} ${e.url}  ${st}`); }
  }, 500);
})().catch((e) => { console.error(e); process.exit(1); });
const watch = new Set();
