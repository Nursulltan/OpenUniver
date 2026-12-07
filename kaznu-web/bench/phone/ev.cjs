// node ev.cjs <порт> "<выражение>" — выполнить выражение в приложении на телефоне (только для отладки)
(async () => { const list = await (await fetch(`http://127.0.0.1:${process.argv[2]}/json/list`)).json();
const ws = new WebSocket(list.find((x) => x.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) { console.log(JSON.stringify(m.result?.result?.value ?? m.result)); process.exit(0); } };
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[3], awaitPromise: true, returnByValue: true } })); })();
