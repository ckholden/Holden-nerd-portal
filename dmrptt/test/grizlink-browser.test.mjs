// Link repeaters in a real browser: the real dmrptt/index.html in headless Chrome at 320 and 390 px, with a fake hub.
// Run from the repo root:  node dmrptt/test/grizlink-browser.test.mjs [folder for the pictures] [320|390]
// Offline: Chrome can look up no name at all, and every request that is not for the local folder server is answered here or refused.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { FakeHub, G, C, HUB } from './grizlink-fake.mjs';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', OUT = process.argv[2] || '', WIDTHS = process.argv[3] ? [+process.argv[3]] : [320, 390];
const sleep = ms => new Promise(r => setTimeout(r, ms)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml' };
const site = http.createServer((q, r) => { const f = path.join('dmrptt', decodeURIComponent(q.url.split('?')[0])); try { const b = fs.readFileSync(f); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => site.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + site.address().port;

async function browser() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'griz-chrome-'));
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let s = ''; p.stderr.on('data', d => { s += d; const m = /DevTools listening on (ws:\S+)/.exec(s); if (m) ok(m[1]); }); p.on('exit', () => no(new Error('Chrome stopped: ' + s))); });
  const ws = new WebSocket(url); await new Promise(r => { ws.onopen = r; }); let id = 0; const wait = {}, on = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait[d.id]; delete wait[d.id]; if (d.error) w[1](new Error(d.error.message)); else w[0](d.result); } else on.forEach(f => f(d)); };
  const send = (method, params, sessionId) => new Promise((ok, no) => { wait[++id] = [ok, no]; ws.send(JSON.stringify({ id, method, params: params || {}, sessionId })); });
  return { send, on: f => on.push(f), stop: async () => { await send('Browser.close').catch(() => 0); await new Promise(r => { if (p.exitCode !== null) r(); else { p.on('exit', r); setTimeout(r, 5000); } }); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ } } };
}
const FIREBASE = `(function(){var a={onAuthStateChanged:function(){},onIdTokenChanged:function(){},isSignInWithEmailLink:function(){return false},getRedirectResult:function(){return Promise.resolve({})},setPersistence:function(){return Promise.resolve()}};var f=window.firebase={initializeApp:function(){return f},auth:function(){return a},messaging:function(){return {onMessage:function(){}}},apps:[]};f.auth.Auth={Persistence:{LOCAL:'local'}};f.auth.GoogleAuthProvider=function(){};f.messaging.isSupported=function(){return false};})();`;
const FREQ = { 551583: ['147.040/440.550 (+)', 'Prineville, OR'], 27584: ['145.410', 'Corbett, Oregon'], 551585: ['440.025', 'Happy Valley, OR'], 551586: ['147.020', 'Medford, OR'], 27583: ['145.150', 'Hood River, Oregon'], 27587: ['145.190', 'The Dalles, Oregon'] };
const K = 551584, J = 2554, APART = { [G]: 'T551584', [K]: 'T551583,T551585,T551586', 551585: 'T551584', 551586: 'T551584', [C]: 'T2554', [J]: 'T27584,T27583,T27587', 27583: 'T2554', 27587: 'T2554', 27339: 'T27401', 27401: 'T27339' };

async function run(width) {
  const B = await browser(), { targetId } = await B.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await B.send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (m, p) => B.send(m, p, sessionId), errors = [], outside = [], shots = [], stats = [], W = { world: APART, delay: 0, hub: new FakeHub(() => Date.now()) };
  const hdr = o => Object.entries(o).map(([name, value]) => ({ name, value })), CORS = { 'access-control-allow-origin': BASE, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST' };
  const reply = (id, code, body, h) => cdp('Fetch.fulfillRequest', { requestId: id, responseCode: code, responseHeaders: hdr({ ...CORS, ...h }), body: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)).toString('base64') }).catch(() => 0);
  B.on(async d => {
    if (d.sessionId !== sessionId) return;
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Page.javascriptDialogOpening') cdp('Page.handleJavaScriptDialog', { accept: false });
    if (d.method !== 'Fetch.requestPaused') return;
    const { requestId: id, request: q } = d.params, u = q.url;
    if (u.startsWith(BASE + '/') || /^(data|blob|about):/.test(u)) { cdp('Fetch.continueRequest', { requestId: id }).catch(() => 0); return; }
    if (u.includes('/firebasejs/')) { reply(id, 200, u.includes('app-compat') ? FIREBASE : '', { 'content-type': 'text/javascript' }); return; }
    if (u.startsWith('https://stats.allstarlink.org/api/stats/')) { const n = u.split('/').pop(), w = W.world[n]; stats.push(+n);
      reply(id, 200, w === undefined ? { stats: null } : { stats: { data: { time: String(Date.now() / 1000), nodes: w, linkedNodes: w.split(',').map(x => x.slice(1)).filter(x => FREQ[x]).map(x => ({ name: x, node_frequency: FREQ[x][0], server: { Location: FREQ[x][1] } })) } } }); return; }
    if (u.startsWith(HUB + '/')) { if (q.method === 'OPTIONS') { reply(id, 204, ''); return; }
      const r = W.hub.handle(q.method, u.slice(HUB.length), q.headers, q.postData); if (W.delay) await sleep(W.delay);
      if (r) reply(id, r.code, r.body, { 'content-type': 'application/json' }); else cdp('Fetch.failRequest', { requestId: id, errorReason: 'ConnectionReset' }).catch(() => 0); return; }
    outside.push(u); cdp('Fetch.failRequest', { requestId: id, errorReason: 'BlockedByClient' }).catch(() => 0);
  });
  const js = async e => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(e.slice(0, 80) + ': ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const until = async (e, what, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${e})`)) return; await sleep(60); } throw new Error(width + ': never came: ' + (what || e) + '\n' + await js(`document.getElementById('griz')?document.getElementById('griz').innerText:''`)); };
  const size = h => cdp('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 2, mobile: true }), H = width === 320 ? 568 : 844;
  const q = s => `document.querySelector(${JSON.stringify('#griz ' + s)})`, card = `${q('.gzc')}.innerText`, hubc = `document.querySelectorAll('#griz .gzc')[1].innerText`, head = t => until(`${card}.includes(${JSON.stringify(t)})`, t), hub = t => until(`${hubc}.includes(${JSON.stringify(t)})`, t);
  const tap = async sel => { const p = await js(`(function(){var e=${sel.includes('document.') ? sel : q(sel)};if(!e||e.disabled||!e.offsetParent)return null;e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===e||e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))];})()`);
    assert.ok(p && p[2], width + ': nothing to tap at ' + sel); const at = { x: p[0], y: p[1], button: 'left', clickCount: 1 }; await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }); };
  const inHub = t => `[...document.querySelectorAll('#griz .gzc')[1].querySelectorAll('button')].find(function(b){return b.textContent===${JSON.stringify(t)}})`, byText = t => `[...document.querySelectorAll('#griz button')].find(function(b){return b.textContent===${JSON.stringify(t)}&&b.offsetParent})`;
  const shot = async name => {      // the whole screen, however long it is; and every time: nothing wider than the phone, nothing too small to tap
    const need = await js(`(function(){var b=document.querySelector('.gzb');return Math.ceil(b.scrollHeight+b.getBoundingClientRect().top)})()`); await size(Math.max(H, need)); await sleep(80);
    const bad = await js(`(function(){var out=[],b=document.querySelector('.gzb');if(b.scrollWidth>b.clientWidth||document.documentElement.scrollWidth>innerWidth)out.push('wider than the screen');[].forEach.call(document.querySelectorAll('#griz button,#griz a[href],#griz summary,#griz input'),function(e){if(!e.offsetParent)return;var r=e.getBoundingClientRect();if(r.height<47.5||r.width<44)out.push('small: '+(e.textContent||e.id)+' '+r.width+'x'+r.height);if(r.right>innerWidth+.5||r.left<-.5)out.push('off the edge: '+e.textContent);if(e.scrollWidth>e.clientWidth+1&&e.tagName!=='INPUT')out.push('cut text: '+e.textContent);if(!(e.textContent.trim()||e.getAttribute('aria-label')||e.labels&&e.labels.length))out.push('no name for a screen reader');});return out;})()`);
    assert.deepEqual(bad, [], width + ' ' + name);
    if (OUT) { const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const f = path.join(OUT, name + '-' + width + '.png'); fs.writeFileSync(f, Buffer.from(data, 'base64')); shots.push(f); }
    await size(H); };
  const open = async (hubSet, world, wait) => { await js(`HoldenGriz.close();HoldenASL._reset();0`); W.world = world || APART; W.delay = 0; W.hub = new FakeHub(() => Date.now()); W.hub.checkS = 2; W.hub.linkS = 3; if (hubSet) hubSet(W.hub); await js(`document.querySelector('[data-fk=griz]').click()`); if (wait !== false) { await until(`!/Checking/.test(${q('.gzc+.gzw')}.textContent)`, 'the check'); await until(`!/Asking your hub/.test(${hubc})`, 'the hub'); } };
  const posts = () => W.hub.posts();
  const boot = async () => { await cdp('Page.navigate', { url: BASE + '/index.html' }); await sleep(300); await until(`document.readyState==='complete'&&typeof openFind==='function'&&window.HoldenGriz`, 'the page', 20000); assert.deepEqual(errors, [], 'the page itself starts');
    await js(`window.__tok=['tok-1',0];user={getIdToken:function(f){window.__tok[1]++;return Promise.resolve(window.__tok[0]);}};myCall='KJ7DTS';$('signin').style.display='none';$('app').style.display='';if($('tour'))$('tour').hidden=true;openFind();0`); await until(`document.querySelector('[data-fk=griz]')`, 'the button in Find'); };
  try {
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] }); await size(H); await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await boot();

    /* Find open for 4 seconds: nothing to the hub, no token asked, nothing to AllStar */
    await sleep(4000); assert.equal(W.hub.log.length + stats.length + await js('window.__tok[1]'), 0, 'opening Find alone sends nothing');
    if (OUT) { await js(`document.querySelector('[data-fk=griz]').scrollIntoView({block:'center'})`); const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, '00-find-' + width + '.png'), Buffer.from(data, 'base64')); shots.push(path.join(OUT, '00-find-' + width + '.png')); }

    /* ready -> confirm -> checking -> linking -> linked by your node */
    await open(); await head('Not linked'); assert.equal(await js(`${q('.gzd')}.open`), false, 'the phone way is folded away'); assert.ok(W.hub.log.every(x => x.method === 'GET')); await shot('01-ready');
    await tap('[data-k=link]'); await head('Link Grizzly and Corbett?'); assert.equal(posts().length, 0, 'the first tap only asks'); assert.equal(await js(`${q('[data-k=go]')}.textContent`), 'Link for 4 hours'); await shot('02-confirm');
    await tap('[data-k=h12]'); assert.equal(await js(`${q('[data-k=go]')}.textContent`), 'Link for 12 hours'); await tap('[data-k=h1]'); await tap('[data-k=go]'); await head('Checking for a loop'); assert.equal(posts().length, 1); assert.deepEqual([JSON.parse(posts()[0].text).nodes, JSON.parse(posts()[0].text).hours, JSON.parse(posts()[0].text).force], [[G, C], 1, false]);
    assert.ok(await js(`document.activeElement&&document.getElementById('griz').contains(document.activeElement)`), 'the focus stays in the card'); await shot('03-checking'); await head('Linking'); assert.ok(!(await js(`!${q('.gzd')}.hidden`)), 'no phone code meanwhile'); assert.ok(!/2 nodes linked/.test(await js(hubc)), 'nothing is called linked before it is'); await shot('04-linking');
    await head('Linked by your node'); await hub('2 nodes linked'); assert.equal(posts().length, 1); assert.ok(!(await js(`${q('.gzb')}.innerText`)).includes('*1')); await shot('05-linked');
    await tap(inHub('Extend or change the time')); await shot('06-change-time'); await tap('[data-k=x12]'); await hub('12 h left'); assert.deepEqual(posts()[1].path, '/extend'); assert.equal(posts().length, 2);
    await js(`HoldenGriz.close()`); const quiet = W.hub.log.length; await sleep(4000); assert.equal(W.hub.log.length, quiet, 'closed = quiet'); await js(`HoldenASL._reset();document.querySelector('[data-fk=griz]').click()`); await head('Linked by your node');
    await tap('[data-k=unlink]'); await hub('Nothing linked'); assert.equal(posts().length, 3); assert.deepEqual(JSON.parse(posts()[2].text), { nodes: [G, C] });

    await open(h => { h.put(C); h.linkS = 20; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Linking'); assert.deepEqual(JSON.parse(posts()[0].text).nodes, [G], 'only the one that is missing'); await tap('[data-k=stop]'); await hub('1 node linked'); assert.deepEqual(JSON.parse(posts()[1].text), { nodes: [G] }, 'Stop leaves what was there before'); assert.equal(posts().length, 2);

    /* refusals */
    await open(h => { h.refuse.all = 'joined'; h.checkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Already joined another way'); assert.equal(await js(`!!${q('.gzc')}.querySelector('button')`), false, 'no button'); await shot('07-refused-joined');
    await open(h => { h.refuse.all = 'unknown'; h.checkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Link anyway?'); assert.equal(posts().length, 1); await shot('08-link-anyway'); await tap('[data-k=force]'); await head('Linked by your node'); assert.equal(posts().length, 2); assert.equal(JSON.parse(posts()[1].text).force, true);
    for (const [c, t] of [['noanswer', 'accept the link within 30 seconds'], ['cap', 'a lot of links'], ['blocked', 'do-not-link'], ['badnode', 'be linked'], ['full', '4 nodes at most'], ['off', 'switched off'], ['asterisk', 'running'], ['unregistered', 'see your node']]) { await open(h => { h.refuse.all = c; h.checkS = 0; h.linkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head(t); if (c === 'noanswer') await shot('09-refused-noanswer'); }

    /* not available: the phone steps open by themselves */
    await open(h => { h.down = true; }); await head('or was just used'); assert.equal(await js(`${q('.gzd')}.hidden`), true, 'just used and now silent: no link code'); await shot('24-just-used-now-silent');
    await boot(); await open(h => { h.down = true; }); await hub('reach it'); assert.equal(await js(`${q('.gzd')}.open`), true); assert.ok((await js(`${q('.gzd')}.innerText`)).includes('*327584')); await shot('10-hub-not-reachable');
    await open(h => { h.ready = false; h.why = 'off'; }); await hub('Switched off'); assert.equal(await js(`!!${q('[data-k=link]')}`), false); await shot('11-hub-off');
    await open(h => { h.ready = false; h.why = 'unregistered'; }); await hub('see it'); await shot('12-hub-not-ready');
    await js(`window.__tok[0]='old'`); await open(null, APART); await hub('Sign in again'); await shot('13-sign-in'); await js(`window.__tok[0]='tok-1'`);

    /* lost in the middle, then back */
    await open(h => { h.linkS = 6; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Linking'); W.hub.down = true; await head('Lost contact with your hub'); await shot('14-lost-in-the-middle'); W.hub.down = false; await head('Linked by your node'); assert.equal(posts().length, 1);
    await open(h => { h.lose = 'before'; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('get that tap'); assert.equal(posts().length, 1); await shot('15-tap-lost');

    /* linked twice, time nearly over, unlinking fails, dropped for a loop */
    await open(h => h.put(G, C), { ...APART, [G]: 'T551584,T697846', [C]: 'T2554,T697846', [K]: APART[K] + ',T2554', [J]: APART[J] + ',T551584' }); await head('Linked twice'); await shot('16-linked-twice');
    await open(h => { h.put(G, C); h.ends = h.s() + 8 * 60; }, { ...APART, [G]: 'T551584,T697846', [C]: 'T2554,T697846' }); await head('Linked by your node'); await hub('8 min left'); await shot('17-time-nearly-over');
    W.hub.lose = '500'; W.hub.stuck = true; await tap('[data-k=unlink]'); await head('go through'); await head('Linked by your node'); assert.equal(posts().length, 1); await shot('18-unlink-failed');
    await open(h => { h.put(G, 27339); h.last = { code: 'loop', nodes: [551585], at: h.s() - 5 }; }); await hub('second way round'); await shot('19-dropped-for-a-loop');

    /* add a node: by name, by number; what is behind it; can't-tell; remove one; unlink all */
    await open(h => { h.put(G); h.checkS = 0; h.linkS = 0; }); await tap(byText('Add a node')); assert.equal(await js(`document.activeElement.id`), 'gzq'); await cdp('Input.insertText', { text: 'happy valley' }); await until(`${q('.gzgo')}`, 'search results'); assert.ok(!/does not transmit/.test(await js(`document.getElementById('griz').innerText`))); await shot('20-add-search'); const heard = stats.length;
    await js(`$('gzq').value='697846';$('gzq').dispatchEvent(new Event('input'))`); await until(`${q('.gzadd')}.innerText.includes('be linked')`); assert.equal(await js(`!!${q('.gzgo')}`), false); await js(`$('gzq').value='27339';$('gzq').dispatchEvent(new Event('input'))`); await until(`${q('.gzgo')}&&${q('.gzgo')}.innerText.includes('27339')`); assert.equal(stats.length, heard, 'typing asks AllStar nothing');
    const typed = W.hub.log.length; await js(`$('gzq').focus()`); await until('true'); await tap('.gzgo'); await until(`document.querySelector('#griz').innerText.includes('Linked behind it')||document.querySelector('#griz').innerText.includes('Not linked to anything')`, 'what is behind it'); assert.equal(posts().length, 0); await shot('21-add-picked');
    await tap(byText('Link for 4 hours')); await hub('2 nodes linked'); assert.equal(posts().length, 1); assert.deepEqual(JSON.parse(posts()[0].text).nodes, [27339]); await shot('22-added');
    await tap('[data-k=r27339]'); await hub('1 node linked'); assert.deepEqual(JSON.parse(posts()[1].text), { nodes: [27339] }); await tap(byText('Unlink all')); await hub('Nothing linked'); assert.deepEqual(JSON.parse(posts()[2].text), { all: true });
    await open(h => { h.put(G); h.refuse.all = 'unknown'; h.checkS = 0; }); await tap(byText('Add a node')); await cdp('Input.insertText', { text: '41234' }); await until(`${q('.gzgo')}`); await tap('.gzgo'); await tap(byText('Link for 4 hours')); await hub('Link anyway?'); await shot('23-add-unknown'); await tap(byText('Don\u2019t link')); await until(`!/Link anyway/.test(${hubc})`); assert.equal(posts().length, 1);

    /* keys: Tab stays inside, Escape goes back to Find with the focus on the button; other accounts see nothing */
    for (let i = 0; i < 30; i++) { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); assert.ok(await js(`$('griz').contains(document.activeElement)`), 'Tab stays inside'); }
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); assert.equal(await js(`$('griz').hidden&&document.activeElement.dataset.fk`), 'griz'); assert.equal(await js('FD.open'), true);
    assert.equal(await js(`(function(){var d=document.createElement('div');['KK7ION','',null].forEach(function(c){HoldenGriz.button(d,c)});return d.childNodes.length})()`), 0);
    assert.ok(stats.every(n => n !== 697846), 'our own node is never looked up'); assert.equal(await js(`$('griz').innerHTML.includes('tok-1')`), false);
    const mine = errors.filter(e => /griz|asldir/i.test(e)); assert.deepEqual(mine, []); assert.ok(outside.every(u => !/aslhub|allstarlink/.test(u)));
    console.log(width + ' px: all passed. Page errors not from this card: ' + (errors.length - mine.length) + '. Outside requests refused: ' + [...new Set(outside.map(u => new URL(u).host))].join(', '));
    return shots;
  } finally { await B.stop(); }
}
if (OUT) fs.mkdirSync(OUT, { recursive: true });
let bad = 0, all = []; for (const r of await Promise.allSettled(WIDTHS.map(run))) if (r.status === 'fulfilled') all.push(...r.value); else { bad++; console.error('FAIL', r.reason.stack || r.reason); }
site.close(); process.exitCode = bad ? 1 : 0; if (!bad) console.log('grizlink-browser: all passed');
