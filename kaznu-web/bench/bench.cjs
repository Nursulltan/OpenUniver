// Замер скорости интерфейса на демо-данных: node bench.cjs <url> [повторов]
// Сценарий — как у студента: приложение уже открывали раньше (память заполнена), запускаем снова и смотрим,
// через сколько миллисекунд на экране появляются данные. Задержку сайта задаёт demo.cjs (DELAY).
const { spawn } = require('child_process'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.argv[2], RUNS = Number(process.argv[3] || 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

(async () => {
  const port = 9400 + Math.floor(Math.random() * 400);
  const ud = path.join(process.env.TEMP, 'edgebench-' + Date.now());
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, '--user-data-dir=' + ud, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { await sleep(200); try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result.result.value; };
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  // слабый телефон: процессор в 4 раза медленнее
  await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 4) });
  // ждём, пока на экране появится текст (замер внутри страницы от начала навигации)
  const until = (js) => ev(`new Promise((res) => { const t0 = performance.now(); (function f() { try { if (${js}) return res(Math.round(performance.now())); } catch {} if (performance.now() - t0 > 20000) return res(-1); requestAnimationFrame(f); })(); })`);
  const SUBJ = `document.querySelector('#last .file b')?.textContent.includes('анализ')`;

  // первый запуск: принять соглашение, дать приложению всё скачать и запомнить
  await send('Page.navigate', { url: BASE + '/blank.html' }); await sleep(500);
  await ev(`localStorage.clear(); localStorage.setItem('settings', JSON.stringify({ termsAccepted: true, notify: false })); true`);
  await send('Page.navigate', { url: BASE + '/' }); await sleep(9000);
  await ev(`(async () => { tab('grades'); await new Promise(r => setTimeout(r, 4000)); return true })()`);

  const home = [], grades = [], hero = [];
  for (let i = 0; i < RUNS; i++) {
    await fetch(BASE + '/stats/reset');
    await send('Page.navigate', { url: BASE + '/' });
    await sleep(50);
    hero.push(await until(`document.querySelector('#hero .name, .hero .name')`));
    home.push(await until(SUBJ));
    // экран «Оценки»: от нажатия до списка предметов
    grades.push(await ev(`new Promise((res) => { const t0 = performance.now(); tab('grades'); (function f() { const b = S.page?._body; if (S.route === 'grades' && b && /анализ/.test(b.textContent) && !b.querySelector('.loadbox, .skel')) return res(Math.round(performance.now() - t0)); if (performance.now() - t0 > 20000) return res(-1); requestAnimationFrame(f); })(); })`));
    await sleep(6000); // фоновые обновления завершаются
    if (i === RUNS - 1) console.log('запросов к сайту за запуск:', JSON.stringify(await (await fetch(BASE + '/stats')).json()));
  }
  console.log(JSON.stringify({ hero: median(hero), lastGrades: median(home), gradesScreen: median(grades), raw: { hero, home, grades } }));
  ws.close(); p.kill();
})().catch((e) => { console.error(e); process.exit(1); });
