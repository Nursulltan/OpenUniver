// отдаёт out.js странице univer.kaznu.kz для аудита (только 127.0.0.1)
require('http').createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/javascript', 'access-control-allow-origin': 'https://univer.kaznu.kz', 'access-control-allow-private-network': 'true' }); s.end(require('fs').readFileSync(__dirname + '/out.js')); }).listen(3051, '127.0.0.1');
