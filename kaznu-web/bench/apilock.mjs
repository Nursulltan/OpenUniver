// Анонимная проверка: выполняет ли univerapi запросы одной сессии по одному (без логина и пароля).
const URL_ = 'https://univerapi.kaznu.kz/student/schedule/';
const r0 = await fetch(URL_, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'culture=ru-RU&day=1' });
const cookie = r0.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const one = async (withCookie) => { const t = performance.now(); const r = await fetch(URL_, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(withCookie ? { cookie } : {}) }, body: 'culture=ru-RU&day=1' }); await r.text(); return performance.now() - t; };
const out = {};
for (const [name, wc] of [['одна сессия', true], ['без сессии', false]]) {
  for (let k = 0; k < 2; k++) {
    let t = performance.now(); for (let i = 0; i < 6; i++) await one(wc); const seq = Math.round(performance.now() - t);
    t = performance.now(); await Promise.all([1, 2, 3, 4, 5, 6].map(() => one(wc))); const par = Math.round(performance.now() - t);
    (out[name] ??= []).push({ поОчереди: seq, одновременно: par });
  }
}
console.log('куки сессии есть:', /ASP\.NET_SessionId/.test(cookie), JSON.stringify(out));
