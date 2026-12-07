// Хронология запросов приложения к univer / univerapi по журналу телефона: node timeline.cjs
// Только время, метод, адрес, статус и размер — без куки, логина и тел запросов.
const { execFileSync } = require('child_process');
const ADB = require('path').join(process.env.USERPROFILE, 'android-build/sdk/platform-tools/adb.exe');
const log = execFileSync(ADB, ['logcat', '-d'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n');
let t0 = null;
const sec = (ts) => { const [h, m, s] = ts.split(':').map(Number); return h * 3600 + m * 60 + s; };
for (const line of log) {
  const ts = line.match(/\d\d:\d\d:\d\d\.\d{3}/)?.[0];
  if (!ts) continue;
  let out = null;
  const req = line.match(/methodData: \{"url":"https:\\\/\\\/(univer|univerapi)\.kaznu\.kz([^"]*)","method":"([A-Z]+)"/);
  if (req) out = `-> ${req[3]} ${req[1]}:${req[2].replace(/\\\//g, '/')}`;
  else if (/methodName: downloadFile/.test(line) && /methodData/.test(line)) out = '-> СКАЧИВАНИЕ ' + (line.match(/"url":"([^"]*)"/)?.[1] || '').replace(/\\\//g, '/').replace(/^https:\/\/univer\.kaznu\.kz/, '');
  else if (/Line 333 - Msg: \{"status":/.test(line)) { const st = line.match(/"status":(\d+)/)[1]; const len = line.match(/"Content-Length":"(\d+)"/)?.[1]; out = `<- ${st}${len ? '  ' + Math.round(len / 1024) + ' КБ' : ''}`; }
  else if (/Sending plugin error/.test(line)) out = '<- ОШИБКА ' + (line.match(/"methodName":"(\w+)"/)?.[1] || '') + ' ' + (line.match(/"message":"([^"]{0,60})/)?.[1] || '');
  else if (/pluginId: Filesystem, methodName: downloadFile/.test(line)) continue;
  if (!out) continue;
  if (t0 === null) t0 = sec(ts);
  console.log(`${(sec(ts) - t0).toFixed(2).padStart(7)} с  ${out}`);
}
