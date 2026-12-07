// Замер скорости на настоящем сайте университета — запускаете сами, у себя:
//   node kaznu-web/bench/real-timing.mjs "C:/Users/saken/Desktop/логин.txt" "C:/Users/saken/Desktop/Пароль.txt"
// Логин и пароль читаются из файлов и уходят только на univer.kaznu.kz / univerapi.kaznu.kz (как в приложении).
// На экран выводится ТОЛЬКО время и размер ответов — ни оценок, ни имени, ни пароля.
import { readFileSync } from 'node:fs';
import { Univer } from '../../kaznu-test/univer.mjs';

const [loginFile, passFile] = process.argv.slice(2);
if (!loginFile || !passFile) { console.log('Укажите файлы с логином и паролем'); process.exit(1); }
const login = readFileSync(loginFile, 'utf8').trim(), password = readFileSync(passFile, 'utf8').trim();

const u = new Univer();
u.lang = 'ru';
const rows = [];
const time = async (name, fn) => {
  const t0 = performance.now();
  try { const v = await fn(); rows.push([name, Math.round(performance.now() - t0), JSON.stringify(v ?? '').length, 'ok']); }
  catch (e) { rows.push([name, Math.round(performance.now() - t0), 0, 'ошибка: ' + (e.code || e.message).slice(0, 40)]); }
};
// сколько времени уходит на скачивание страниц, а сколько — на их разбор
const origFetch = u._fetch.bind(u); let net = 0, reqs = 0;
u._fetch = async (...a) => { const t0 = performance.now(); reqs++; const r = await origFetch(...a); net += performance.now() - t0; return r; };

await time('вход', () => u.login(login, password));
const n0 = reqs;
await time('профиль', () => u.profile());
await time('расписание', () => u.schedule());
await time('учебная неделя', () => u.academicWeek());
await time('оценки', () => u.grades());
await time('максимумы', () => u.maxPoints());
await time('экзамены', () => u.exams());
await time('УМКД', () => u.umkdSubjects());
await time('сессия', () => u.session());
u.forget();
const t0 = performance.now();
await time('всё сразу (параллельно)', () => Promise.all([u.profile(), u.schedule(), u.academicWeek(), u.grades(), u.exams(), u.umkdSubjects()]));
const all = Math.round(performance.now() - t0);
u._fetch = origFetch; u.forget();
// разбор страниц без сети: второй вызов берёт страницы из памяти Univer
await u.grades(); const p0 = performance.now(); u._pages.forEach((e) => { e.at = Date.now(); }); await u.grades(); const parse = Math.round(performance.now() - p0);

console.table(rows.map(([name, ms, size, st]) => ({ раздел: name, 'мс': ms, 'размер, байт': size, итог: st })));
console.log(`HTML-запросов к сайту после входа: ${reqs - n0}, суммарно в сети: ${Math.round(net)} мс`);
console.log(`Всё сразу параллельно: ${all} мс. Разбор оценок без сети: ${parse} мс`);
console.log('Источники данных:', JSON.stringify(u.dataSources));
