// Демо-сервер (только выдуманные данные) для замеров скорости: DELAY=мс — задержка ответа сайта университета.
// /api/grades ждёт вдвое дольше (на сайте это 3 страницы), /stats — сколько раз запрашивали каждый раздел.
const http = require('http'), fs = require('fs'), path = require('path');
const DIR = process.env.UI_DIR || path.join(__dirname, '../../kaznu-test');
const SUBJ = [
  ['Математический анализ', 'Ахметов Б. К.', 'ФМФ', '312'],
  ['Алгоритмы и структуры данных', 'Серикова А. Н.', 'ФИТ', '204'],
  ['Базы данных', 'Омаров Д. Т.', 'ФИТ', '118'],
  ['Английский язык', 'Smith J.', 'ГУК', '405'],
  ['Физика', 'Касымова Г. Е.', 'ФФТ', '221'],
  ['Философия', 'Жумабеков Е. С.', 'ГУК', '101'],
];
const T = ['08:00-08:50', '09:00-09:50', '10:00-10:50', '11:00-11:50', '13:00-13:50', '14:00-14:50'];
const KIND = ['лекция', 'практика', 'лабораторная'];
const lessons = [];
[[0, 1, 2, 3], [4, 5, 1], [2, 0, 3, 4], [1, 5, 2], [3, 0, 4], [5, 2]].forEach((day, d) => day.forEach((si, i) => {
  const s = SUBJ[si]; lessons.push({ weekday: d + 1, time: T[i + (d % 2)], subject: s[0], kind: KIND[(si + i) % 3], teacher: s[1], building: s[2], room: s[3], period: '01.09-20.12' });
}));
const grades = { gpa: '3.62', yearStart: 2026, warnings: [], subjects: SUBJ.map(([name, teacher], si) => {
  const v = (a) => String(Math.max(5, Math.min(10, a)));
  const e1 = [['08.09', v(10 - (si % 3)), 'Тест 1'], ['22.09', v(9 - (si % 2)), 'Практическая работа 1'], ['06.10', si === 3 ? 'н' : v(10), 'Коллоквиум'], ['13.10', v(8 + (si % 3)), 'СРС 1']];
  const e2 = [['27.10', v(9), 'Тест 2'], ['03.11', v(10 - (si % 4)), 'Практическая работа 2'], ['07.11', v(8 + (si % 2)), 'СРС 2']];
  const sum = (a) => String(a.reduce((x, [, val]) => x + (Number(val) || 0), 0) * 2 + 20);
  return { name, rk1: sum(e1), rk2: sum(e2), absences: si === 3 ? 1 : 0, parts: [{ kind: 'лекция', group: String(500 + si), teacher,
    blocks: [{ rk: 1, total: sum(e1), entries: e1.map(([date, value, hint]) => ({ date, value, hint })) }, { rk: 2, total: sum(e2), entries: e2.map(([date, value, hint]) => ({ date, value, hint })) }] }] };
}) };
const maxes = Object.fromEntries(SUBJ.map((_, si) => [String(500 + si), {}]));
const umkd = { year: '2026', term: '1', warnings: [], items: SUBJ.map(([title], i) => ({ id: String(700 + i), title, kind: i < 4 ? 'Міндетті' : 'Таңдау' })) };
const folder = { year: '2026', term: '1', entries: [
  { type: 'file', id: 'f1', name: 'Силлабус.pdf', href: '/student/umkd/get/1/700/2026/1', size: '310 Кб', date: '01.09.2026', category: 'Силлабус', group: 'Силлабус', teacher: 'Ахметов Б. К.' },
  { type: 'file', id: 'f2', name: 'Лекция 1. Пределы.pdf', href: '/student/umkd/get/2/700/2026/1', size: '1.2 Мб', date: '03.09.2026', category: 'Конспекты лекций', group: 'Лекции', teacher: 'Ахметов Б. К.' },
  { type: 'file', id: 'f3', name: 'Лекция 2. Производная.pdf', href: '/student/umkd/get/3/700/2026/1', size: '980 Кб', date: '10.09.2026', category: 'Конспекты лекций', group: 'Лекции', teacher: 'Ахметов Б. К.' },
  { type: 'file', id: 'f4', name: 'Практика 1. Задачи.docx', href: '/student/umkd/get/4/700/2026/1', size: '240 Кб', date: '12.09.2026', category: 'Практические занятия', group: 'Практика', teacher: 'Ахметов Б. К.' },
] };
let dl = [{ id: 'f1', name: 'Силлабус.pdf', subject: 'Математический анализ', size: 317000, savedAt: Date.now() - 86400000 }];
const STATS = {};
const DELAY = Number(process.env.DELAY || 0);
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/stats') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(STATS)); }
  if (u.pathname === '/stats/reset') { for (const k in STATS) delete STATS[k]; res.writeHead(200); return res.end('ok'); }
  if (u.pathname === '/blank.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html>'); }
  if (u.pathname.startsWith('/api/')) { STATS[u.pathname] = (STATS[u.pathname] || 0) + 1; if (DELAY && !/^\/api\/(status|saved|downloads|fresh|lang)$/.test(u.pathname)) await new Promise((r) => setTimeout(r, DELAY * (u.pathname === '/api/grades' ? 2 : 1))); }
  if (u.pathname === '/api/exams') return res.writeHead(200, { 'content-type': 'application/json' }), res.end(JSON.stringify({ items: [], warnings: [] }));
  const json = (v, c = 200) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (u.pathname === '/' || /\.(js|html)$/.test(u.pathname) && !u.pathname.startsWith('/api')) {
    const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    const file = f === 'shot.html' ? path.join(__dirname, 'shot.html') : path.join(DIR, f);
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(file));
  }
  if (u.pathname === '/api/status') return json({ loggedIn: true });
  if (u.pathname === '/api/profile') return json({ name: 'Айгерим Нурланова', gpa: '3.62', course: '2', specialty: '6B06102 — Информационные системы', yearStart: 2026 });
  if (u.pathname === '/api/card') return json({ photo: '', sections: [{ pairs: [['Форма обучения', 'очная'], ['Курс', '2'], ['Факультет', 'Информационных технологий']] }] });
  if (u.pathname === '/api/accounts') return json({ accounts: [] });
  if (u.pathname === '/api/teachers') return json({ advisor: { name: 'Серикова А. Н.', email: 'advisor@example.com' }, subjects: SUBJ.map(([name, t]) => ({ name, teachers: [{ kind: 'лекция', name: t }] })) });
  if (u.pathname === '/api/grades') return json(grades);
  if (u.pathname === '/api/session') return json({ years: [{ start: 2025, label: '2025-2026', course: 1, gpa: '3.55', credits: '60', semesters: [{ title: '1 семестр', n: 1, gpa: '3.5', credits: 30, items: [{ name: 'Математика', credits: '5', total: '91', letter: 'A' }, { name: 'Информатика', credits: '5', total: '88', letter: 'B+' }] }] }], warnings: [] });
  if (u.pathname === '/api/schedule') return json({ days: [1, 2, 3, 4, 5, 6], lessons });
  if (u.pathname === '/api/week') return json({ week: 10, total: 15, rk: 2 });
  if (u.pathname === '/api/maxes') return json(maxes);
  if (u.pathname === '/api/downloads') return json(dl);
  if (u.pathname === '/api/umkd') return json(umkd);
  if (u.pathname === '/api/umkd/folder') return json(folder);
  json({ error: 'demo' }, 500);
}).listen(Number(process.env.PORT || 3007), '127.0.0.1', () => console.log('demo http://127.0.0.1:3007'));
