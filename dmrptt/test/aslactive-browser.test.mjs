// "Active now" in a real browser: the real dmrptt/index.html in headless Chrome at 320 and 390 px, with a fake list page.
// Run from the repo root:  node dmrptt/test/aslactive-browser.test.mjs [folder for the pictures] [320|390]
// Offline: Chrome can look up no name at all; every request that is not for the local folder server is answered here or refused. (The way it drives Chrome is grizlink-browser.test.mjs's.)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn } from 'node:child_process'; import { freshProfile } from './profile.mjs';
import assert from 'node:assert/strict';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', OUT = process.argv[2] || '', WIDTHS = process.argv[3] ? [+process.argv[3]] : [320, 390];
const sleep = ms => new Promise(r => setTimeout(r, ms)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml' };
const site = http.createServer((q, r) => { const f = path.join('dmrptt', decodeURIComponent(q.url.split('?')[0])); try { const b = fs.readFileSync(f); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => site.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + site.address().port;
const FIREBASE = `(function(){var a={onAuthStateChanged:function(){},onIdTokenChanged:function(){},isSignInWithEmailLink:function(){return false},getRedirectResult:function(){return Promise.resolve({})},setPersistence:function(){return Promise.resolve()}};var f=window.firebase={initializeApp:function(){return f},auth:function(){return a},messaging:function(){return {onMessage:function(){}}},apps:[]};f.auth.Auth={Persistence:{LOCAL:'local'}};f.auth.GoogleAuthProvider=function(){};f.messaging.isSupported=function(){return false};})();`;
const tr = ([n, call, freq, city]) => `<tr><td><a href="/stats/${n}">${n}</a></td><td><a href="/stats/${n}/networkMap">Bubble</a></td><td><a href="/x">${call}</td><td>${freq}</td><td></td><td>${city}</td><td> <a href="/stats/2002">2002</a> </td></tr>`;
const page = rows => `<title>AllStarLink Keyed Nodes</title><h3>${rows.length} Active Calls</h3><table><tbody>${rows.map(tr).join('')}</tbody></table>`;
const LIST = [[41001, 'W4AAA', '146.610 -', 'London/Ky/USA'], [27074, 'KC7TIG', 'NWLINK Hub', 'Spirit Lake, Id'], [41002, 'N6BBB', '145.420 Mhz', 'Hemet, California USA'], [48369, 'W7JVO', '146.94', 'Bend, OR'], [2462, 'WW7PSR', '146.960-', 'Seattle, WA'],
  [41003, 'K9EVIL', '<img src=x onerror=window.__evil=1>', '&lt;img src=x onerror=window.__evil=1&gt; Supercalifragilisticexpialidocious-Longtown'], [697846, 'KJ7DTS', '', 'Bend, OR'], ...Array.from({ length: 40 }, (_, i) => [42000 + i, 'N0T' + i, '444.' + (100 + i), 'Denton, TX'])];

async function browser() {
  const dir = freshProfile('act-chrome-');
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let s = ''; p.stderr.on('data', d => { s += d; const m = /DevTools listening on (ws:\S+)/.exec(s); if (m) ok(m[1]); }); p.on('exit', () => no(new Error('Chrome stopped: ' + s))); });
  const ws = new WebSocket(url); await new Promise(r => { ws.onopen = r; }); let id = 0; const wait = {}, on = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait[d.id]; delete wait[d.id]; if (d.error) w[1](new Error(d.error.message)); else w[0](d.result); } else on.forEach(f => f(d)); };
  const send = (method, params, sessionId) => new Promise((ok, no) => { wait[++id] = [ok, no]; ws.send(JSON.stringify({ id, method, params: params || {}, sessionId })); });
  return { send, on: f => on.push(f), stop: async () => { await send('Browser.close').catch(() => 0); await new Promise(r => { if (p.exitCode !== null) r(); else { p.on('exit', r); setTimeout(r, 5000); } }); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ } } };
}

async function run(width) {
  const B = await browser(), { targetId } = await B.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await B.send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (m, p) => B.send(m, p, sessionId), errors = [], asked = [], H = width === 320 ? 568 : 844, W = { body: page(LIST), code: 200, delay: 300, cors: true };
  B.on(async d => {
    if (d.sessionId !== sessionId) return;
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method !== 'Fetch.requestPaused') return;
    const { requestId: id, request: q } = d.params, u = q.url, fail = () => cdp('Fetch.failRequest', { requestId: id, errorReason: 'BlockedByClient' }).catch(() => 0);
    const reply = (code, body, type) => cdp('Fetch.fulfillRequest', { requestId: id, responseCode: code, responseHeaders: [{ name: 'content-type', value: type }, ...(W.cors ? [{ name: 'access-control-allow-origin', value: '*' }] : [])], body: Buffer.from(body).toString('base64') }).catch(() => 0);
    if (u.startsWith(BASE + '/') || /^(data|blob|about):/.test(u)) { cdp('Fetch.continueRequest', { requestId: id }).catch(() => 0); return; }
    if (u.includes('/firebasejs/')) { reply(200, u.includes('app-compat') ? FIREBASE : '', 'text/javascript'); return; }
    if (u === 'https://stats.allstarlink.org/stats/keyed') { asked.push(q); await sleep(W.delay); if (W.code) reply(W.code, W.body, 'text/html'); else fail(); return; }
    fail();
  });
  const js = async e => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(e.slice(0, 80) + ': ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const until = async (e, what, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${e})`)) return; await sleep(50); } throw new Error(width + ': never came: ' + (what || e) + '\n' + await js(`$('fdlist').innerText`)); };
  const size = h => cdp('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 2, mobile: true });
  const key = k => `document.querySelector('#fdlist [data-fk="${k}"]')`, text = `$('fdlist').innerText`, sent = () => js(`window.__sent.filter(function(m){return /^(tune|setnet|ptt)$/.test(m.cmd)}).map(function(m){return m.cmd+':'+(m.cmd==='ptt'?m.on:m.tg===undefined?m.net:m.tg)})`);
  const touch = async (x, y) => { await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(30); await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const at = async e => { const p = await js(`(function(){var e=${e};if(!e||!e.offsetParent)return null;e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return [x,y,h===e||e.contains(h)]})()`); assert.ok(p && p[2], width + ': nothing to tap at ' + e); return p; };
  const tap = async e => { const p = await at(e); await touch(p[0], p[1]); };
  const shot = async (name, whole) => { await js(`if($('toast'))$('toast').remove();0`);      // every time: nothing wider than the phone, nothing too small to tap, every button has a name
    if (whole) { await size(Math.max(H, await js(`Math.ceil($('fdbody').scrollHeight+$('fdbody').getBoundingClientRect().top)`))); await sleep(80); }
    const bad = await js(`(function(){var out=[],b=$('fdbody');if(b.scrollWidth>b.clientWidth||document.documentElement.scrollWidth>innerWidth)out.push('wider than the screen');[].forEach.call(document.querySelectorAll('#fdlist button'),function(e){var r=e.getBoundingClientRect();if(r.height<47.5||r.width<44)out.push('small: '+e.textContent+' '+r.width+'x'+r.height);if(r.right>innerWidth+.5||r.left<-.5)out.push('off the edge: '+e.textContent);if(e.scrollWidth>e.clientWidth+1)out.push('cut text: '+e.textContent);if(!(e.textContent.trim()||e.getAttribute('aria-label')))out.push('no name');});return out;})()`);
    assert.deepEqual(bad, [], width + ' ' + name);
    if (OUT) { const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '-' + width + '.png'), Buffer.from(data, 'base64')); } if (whole) await size(H); };
  /* a signed-in page on this network and channel, with a gateway that answers. fresh = the 30 s count starts again */
  const start = async (net, tg, nets, fresh) => { await js(`(function(){ closeFind(true); closePicker(true); ${fresh === false ? '' : 'HoldenActive._reset();'} window.__sent=[]; ctx={state:'running',currentTime:0,resume:function(){}}; ensureMic=function(){return Promise.resolve(true)};
      ws={readyState:1,close:function(){},send:function(s){ var m=JSON.parse(s); window.__sent.push(m); setTimeout(function(){ if(m.cmd==='setnet'){ netAnswer(m.net); applyNet(m.net,0,false); chanGoRun(); } if(m.cmd==='tune'&&!m.startup){ curTG=m.tg; refreshTGUI(); setBridge(true); } },40); }};
      myNets=${JSON.stringify(nets || ['tgif', 'bm', 'holden', 'asl'])}; netPend=null; linkAuto='${net}'; applyNet('${net}',${tg},true); showTab('talk'); window.__sent=[]; openFind(); })();0`); await sleep(60); };
  const list = async () => { await until(`$('fdshield').hidden`); await tap(key('g:air')); await until(`!/Checking/.test(${text})`, 'the list'); };
  try {
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] }); await size(H); await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp('Page.navigate', { url: BASE + '/index.html' }); await sleep(300); await until(`document.readyState==='complete'&&typeof openFind==='function'&&window.HoldenActive`, 'the page', 20000); assert.deepEqual(errors, [], 'the page itself starts');
    await js(`user={getIdToken:function(){return Promise.resolve('t')}};myCall='N0CALL';$('signin').style.display='none';$('app').style.display='';if($('tour'))$('tour').hidden=true;0`);

    /* who sees it, and nothing is asked before it is opened */
    await start('holden', 33611, ['tgif', 'bm', 'holden']); assert.equal(await js(`!!${key('g:air')}`), false, 'no AllStar, no button');
    await start('holden', 33611); assert.equal(await js(`!!${key('g:air')}`), true); await js(`talkPaint();findPaint();0`); await sleep(1500); assert.equal(asked.length, 0, 'opening Find asks nothing'); await at(key('g:air')); await shot('01-find');

    /* opened: one request, West Coast first, words only */
    await tap(key('g:air')); await until(`/Checking who is on the air/.test(${text})`); assert.equal(await js(`$('fdh').textContent`), 'Active now'); await until(`!/Checking/.test(${text})`); assert.equal(asked.length, 1); assert.equal(asked[0].method, 'GET'); assert.ok(!asked[0].headers.Authorization && !asked[0].headers.Cookie);
    const order = await js(`[].map.call(document.querySelectorAll('#fdlist [data-fk^="m:"]'),function(b){return +b.dataset.fk.split(':')[2]})`); assert.deepEqual(order.slice(0, 5), [48369, 2462, 41002, 41001, 27074]); assert.equal(order.length, 28); assert.ok(!order.includes(697846));
    assert.deepEqual(await js(`[].map.call(document.querySelectorAll('#fdlist h3'),function(h){return h.textContent})`), ['West Coast', 'Everywhere else']); assert.match(await js(text), /Bend 146\.94 · W7JVO/); assert.match(await js(text), /NWLINK hub/); assert.equal(await js(`$('fdstat').textContent`), '46 active nodes');
    assert.equal(await js(`window.__evil`), undefined); assert.equal(await js(`document.querySelectorAll('#fdlist img').length`), 0); assert.match(await js(text), /<img src=x/, 'shown as words'); assert.deepEqual(await sent(), [], 'looking at the list tunes nothing');
    await shot('02-active'); await shot('03-active-whole', true);
    await js(`for(var i=0;i<20;i++){talkPaint();findPaint()};0`); await sleep(200); assert.equal(asked.length, 1, 'drawing it again asks nothing'); await tap(key('more')); assert.equal(await js(`document.querySelectorAll('#fdlist [data-fk^="m:"]').length`), 46);
    await tap(key('air')); assert.match(await js(text), /Just checked\. You can check again in \d+ seconds?\./); assert.equal(asked.length, 1, 'not twice in 30 s'); await at(key('air')); await shot('04-too-soon');
    await tap(`$('fdback')`); assert.equal(await js(`$('fdh').textContent`), 'Find'); await list(); assert.equal(asked.length, 1, 'opened again inside 30 s: the same list');

    /* one tap = one tune, by the normal way */
    await sleep(600); await tap(key('m:asl:48369')); await until(`curNet==='asl'&&curTG===48369`, 'the tune'); await sleep(200); assert.deepEqual(await sent(), ['setnet:asl', 'tune:48369']); assert.equal(await js(`FD.open||!$('fdsheet').hidden||!!FD.sheet`), false); await until(`$('fdshield').hidden`); assert.equal(await js(`ptt||micWait`), false);
    if (OUT) { const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, '05-on-talk-' + width + '.png'), Buffer.from(data, 'base64')); }
    await js(`openFind();0`); await list(); assert.match(await js(`${key('m:asl:48369')}.innerText`), /You’re on it/); await sleep(600); await tap(key('m:asl:48369')); await sleep(200); assert.deepEqual(await sent(), ['setnet:asl', 'tune:48369'], 'on it already: nothing sent');
    await js(`openFind();0`); await list(); await sleep(600); { const p = await at(key('m:asl:41002')); await touch(p[0], p[1]); await sleep(90); await touch(p[0], p[1]); } await sleep(300); assert.deepEqual((await sent()).slice(2), ['tune:41002'], 'a double tap: one tune, no talking'); assert.match(await js(`nameSaved('asl',41002)`), /N6BBB/);

    /* the tap that opened it, twice: no tune. And refused taps leave nothing behind */
    await start('holden', 33611, null, false); { const p = await at(key('g:air')); await touch(p[0], p[1]); await sleep(120); await touch(p[0], p[1]); } await sleep(300); assert.deepEqual(await sent(), [], 'a leftover tap on a row does not tune'); assert.equal(await js(`FD.open`), true);
    await sleep(500); await js(`ws.readyState=3;0`); await tap(key('m:asl:2462')); await sleep(100); assert.deepEqual([await sent(), await js(`FD.open&&!FD.sheet`)], [[], true], 'not connected'); await js(`ws.readyState=1;ptt=true;0`); await tap(key('m:asl:2462')); assert.deepEqual([await sent(), await js(`FD.open&&!FD.sheet`)], [[], true], 'keyed'); await js(`ptt=false;0`);
    await tap(key('s:asl:2462')); assert.equal(await js(`favsOf('asl').indexOf(2462)>=0`), true, 'the star still works'); await tap(key('s:asl:2462'));

    /* typing while it is open: the ordinary results, with the ordinary sheet */
    await js(`$('fdq').value='corbett';$('fdq').dispatchEvent(new Event('input'));0`); await tap(key('m:asl:27584')); assert.equal(await js(`!$('fdsheet').hidden`), true); assert.deepEqual(await sent(), []);

    /* it can't be read: a bad answer, no signal, a page that is something else, the browser not allowed. Nobody on */
    for (const [name, set] of [['429', { code: 429, body: 'slow down' }], ['no signal', { code: 0 }], ['another page', { code: 200, body: '<html>Maintenance</html>' }], ['not allowed', { code: 200, body: page(LIST), cors: false }]]) { Object.assign(W, { cors: true }, set); const n = asked.length; await start('holden', 33611); await list(); assert.match(await js(text), /Couldn’t get the list of active nodes/, name); assert.equal(await js(`document.querySelectorAll('#fdlist .fdr').length`), 0); assert.equal(asked.length, n + 1); if (name === '429') { await shot('06-failed'); await tap(key('air')); assert.equal(asked.length, n + 1, 'no retry before 30 s'); } }
    Object.assign(W, { code: 200, body: page([]), cors: true }); await start('holden', 33611); await list(); assert.match(await js(text), /Nobody was on the air when we checked/); await shot('07-nobody');
    Object.assign(W, { body: page([LIST[0]]), delay: 800 }); await start('holden', 33611); await tap(key('g:air')); await sleep(100); await js(`closeFind();0`); await sleep(1200); assert.equal(await js(`$('fdlist').textContent`), '', 'closed while it was loading: nothing is drawn'); await js(`openFind();0`); await list(); assert.match(await js(text), /Nobody on the West Coast right now/);
    assert.deepEqual(errors, []); console.log(width + ' px: Active now: all passed');
  } finally { await B.stop(); }
}
const res = await Promise.allSettled(WIDTHS.map(run)); site.close();
for (const r of res) if (r.status === 'rejected') { console.error(r.reason); process.exitCode = 1; }
