// Встраивается в приложение на телефоне (через USB-отладку): записывает нативные запросы (CapacitorHttp, скачивание).
// Только плагин, метод, адрес без домена, статус и время — без тел запросов и ответов.
(function () {
  var L = window.__net = window.__net || [];
  var t0 = performance.now();
  var open = {};
  function wrap() {
    var C = window.Capacitor;
    if (!C || !C.toNative || C.__p) return;
    var tn = C.toNative, fn = C.fromNative;
    C.toNative = function (p, m, a) {
      var id = tn.apply(this, arguments);
      if (p === 'CapacitorHttp' || (p === 'Filesystem' && m === 'downloadFile')) {
        var e = { p: p, m: m, method: (a && a.method) || '', url: String((a && a.url) || '').replace(/^https:\/\/(univer|univerapi)\.kaznu\.kz/, '$1:'), at: Math.round(performance.now() - t0), s: performance.now() };
        L.push(e); open[id] = e;
      }
      return id;
    };
    C.fromNative = function (r) {
      var e = r && open[r.callbackId];
      if (e && e.ms === undefined) {
        e.ms = Math.round(performance.now() - e.s);
        e.st = r.success ? ((r.data && r.data.status) || 'ok') : 'ОШИБКА ' + String((r.error && r.error.message) || '').slice(0, 80);
        delete open[r.callbackId];
      }
      return fn.apply(this, arguments);
    };
    C.__p = 1;
  }
  wrap(); setInterval(wrap, 1);
  window.addEventListener('error', function (ev) { L.push({ p: 'JS', m: 'error', url: String(ev.message).slice(0, 120), at: Math.round(performance.now() - t0), ms: 0, st: '' }); });
})();
