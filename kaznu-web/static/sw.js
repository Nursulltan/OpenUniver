// Service worker: хранит файлы приложения на телефоне, чтобы оно открывалось без интернета.
// Данные университета сюда не попадают (они идут через WebSocket и хранятся в localStorage).
const VERSION = '__VERSION__';
const SHELL = ['/', '/index.html', '/i18n.js', '/design.js', '/lock.js', '/backend.js', '/manifest.webmanifest', '/icons/icon-180.png', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname === '/relay') return;
  // сначала из памяти телефона (мгновенно и без сети); новая версия скачается при следующей установке SW
  const key = e.request.mode === 'navigate' ? '/index.html' : url.pathname;
  e.respondWith(caches.match(key).then((hit) => hit || fetch(e.request)));
});
// нажатие на уведомление открывает приложение
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('/'))));
});
