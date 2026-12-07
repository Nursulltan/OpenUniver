// Собирает веб-версию в www/: интерфейс из kaznu-test + backend-web.js (вход, разбор страниц, TLS) одним файлом.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const UI = '../kaznu-test/';
await mkdir('www', { recursive: true });
for (const f of ['i18n.js', 'design.js', 'lock.js']) await cp(UI + f, 'www/' + f);
await cp('static/icons', 'www/icons', { recursive: true });
await cp('static/manifest.webmanifest', 'www/manifest.webmanifest');

await build({
  entryPoints: ['src/backend-web.js'], bundle: true, format: 'iife', platform: 'browser',
  target: ['safari15', 'chrome100'], outfile: 'www/backend.js', minify: true, legalComments: 'none',
  alias: { cheerio: '../kaznu-app/src/cheerio-dom.js', crypto: './src/crypto-shim.js' },
  loader: { '.pem': 'text' },
});

// index.html: значок и режим «приложения» для iPhone, высота экрана под Safari, регистрация service worker
const HEAD = `
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icons/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Open Univer">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="#f3f5fa">
<meta name="format-detection" content="telephone=no">
<style>
  /* Safari: 100vh больше видимой области — берём реальную высоту экрана */
  @supports (height: 100dvh) { .phone { height: 100dvh; } @media (min-width: 500px) { .phone { height: calc(100dvh - 32px); } } }
  html, body { overscroll-behavior: none; }
  /* iPhone увеличивает страницу при фокусе на поле со шрифтом меньше 16px */
  @supports (-webkit-touch-callout: none) { input, textarea, select { font-size: max(16px, 1em) !important; } }
</style>`;
const SW = `<script>if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js');</script>`;
let html = await readFile(UI + 'index.html', 'utf8');
html = html.replace('</head>', HEAD + '\n</head>').replace(/<\/body>(?![\s\S]*<\/body>)/, SW + '\n</body>');
await writeFile('www/index.html', html);

// версия кэша = отпечаток всех файлов: новая сборка — телефон скачает её при следующем запуске
const hash = createHash('sha256');
for (const f of ['index.html', 'backend.js', 'i18n.js', 'design.js', 'lock.js']) hash.update(await readFile('www/' + f));
const version = 'ou-' + hash.digest('hex').slice(0, 12);
await writeFile('www/sw.js', (await readFile('static/sw.js', 'utf8')).replace('__VERSION__', version));
console.log('www готов', version);
