// Link repeaters in a real browser: the real dmrptt/index.html in headless Chrome at 320 and 390 px, with a fake hub.
// Run from the repo root:  node dmrptt/test/grizlink-browser.test.mjs [folder for the pictures] [320|390]     (two parts per width, side by side)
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

async function run(width, part) {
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
  const behind = `!/Checking what is linked/.test(document.getElementById('griz').innerText)`;      // its answer moves the button under the finger of a test
  const inHub = t => `[...document.querySelectorAll('#griz .gzc')[1].querySelectorAll('button')].find(function(b){return b.textContent===${JSON.stringify(t)}})`, byText = t => `[...document.querySelectorAll('#griz button')].find(function(b){return b.textContent===${JSON.stringify(t)}&&b.offsetParent})`;
  const shot = async name => {      // the whole screen, however long it is; and every time: nothing wider than the phone, nothing too small to tap
    const need = await js(`(function(){var b=document.querySelector('.gzb');return Math.ceil(b.scrollHeight+b.getBoundingClientRect().top)})()`); await size(Math.max(H, need)); await sleep(80);
    const bad = await js(`(function(){var out=[],b=document.querySelector('.gzb');if(b.scrollWidth>b.clientWidth||document.documentElement.scrollWidth>innerWidth)out.push('wider than the screen');[].forEach.call(document.querySelectorAll('#griz button,#griz a[href],#griz summary,#griz input'),function(e){if(!e.offsetParent)return;var r=e.getBoundingClientRect();if(r.height<47.5||r.width<44)out.push('small: '+(e.textContent||e.id)+' '+r.width+'x'+r.height);if(r.right>innerWidth+.5||r.left<-.5)out.push('off the edge: '+e.textContent);if(e.scrollWidth>e.clientWidth+1&&e.tagName!=='INPUT')out.push('cut text: '+e.textContent);if(!(e.textContent.trim()||e.getAttribute('aria-label')||e.labels&&e.labels.length))out.push('no name for a screen reader');});return out;})()`);
    assert.deepEqual(bad, [], width + ' ' + name);
    if (OUT) { const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const f = path.join(OUT, name + '-' + width + '.png'); fs.writeFileSync(f, Buffer.from(data, 'base64')); shots.push(f); }
    await size(H); };
  const gateShot = async name => {      // the question lies over the page: taken as he sees it, and nothing cut, small or off the screen
    const bad = await js(`(function(){var out=[],b=document.getElementById('gzask');if(b.scrollWidth>b.clientWidth)out.push('wider than the screen');[].forEach.call(b.querySelectorAll('h3,p,button'),function(e){var r=e.getBoundingClientRect();if(r.right>innerWidth||r.left<0||r.top<0||r.bottom>innerHeight)out.push('off the screen: '+e.textContent);if(e.scrollWidth>e.clientWidth+1)out.push('cut text: '+e.textContent);if(e.tagName==='BUTTON'&&(r.height<48||r.width<48))out.push('small: '+e.textContent);});return out;})()`);
    assert.deepEqual(bad, [], width + ' ' + name); if (OUT) { const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, name + '-' + width + '.png'); fs.writeFileSync(f, Buffer.from(data, 'base64')); shots.push(f); } };
  const open = async (hubSet, world, wait) => { await js(`HoldenGriz.close();HoldenASL._reset();0`); W.world = world || APART; W.delay = 0; W.off = 0; W.hub = new FakeHub(() => Date.now() + W.off); W.hub.checkS = 2; W.hub.linkS = 3; if (hubSet) hubSet(W.hub); await js(`document.querySelector('[data-fk=griz]').click()`); if (wait !== false) { await until(`!/Checking/.test(${q('.gzc+.gzw')}.textContent)`, 'the check'); await until(`!/Asking your hub/.test(${hubc})`, 'the hub'); } };
  const posts = () => W.hub.posts();
  const boot = async () => { await cdp('Page.navigate', { url: BASE + '/index.html' }); await sleep(300); await until(`document.readyState==='complete'&&typeof openFind==='function'&&window.HoldenGriz`, 'the page', 20000); assert.deepEqual(errors, [], 'the page itself starts');
    await js(`window.__tok=['tok-1',0];user={getIdToken:function(f){window.__tok[1]++;return Promise.resolve(window.__tok[0]);}};myCall='KJ7DTS';$('signin').style.display='none';$('app').style.display='';if($('tour'))$('tour').hidden=true;openFind();0`); await until(`document.querySelector('[data-fk=griz]')`, 'the button in Find'); };
  /* ==== part 2: what the reviewers found (12-25). Each check runs, also after one failed, and all that failed are named ==== */
  const second = async () => {
    const failed = [], it = async (name, f) => { try { await boot(); await f(); } catch (e) { failed.push(name + ': ' + String(e.message).split('\n').slice(0, 9).join(' | ')); } };
    const QB = `document.getElementById('gzask')`, asked = `${QB}&&/Switching to/.test(${QB}.innerText)`, MED = 472921, pair = h => h.put(G, C), BOTH = { ...APART, [G]: 'T551584,T697840', [C]: 'T2554,T697840' };
    const sent = () => js(`window.__sent.filter(function(m){return /^(tune|setnet|ptt)$/.test(m.cmd)}).map(function(m){return m.cmd+':'+(m.cmd==='ptt'?m.on:m.tg===undefined?m.net:m.tg)})`);
    /* the page on a net and channel, with a gateway that answers, a relay that refuses what is not held (window.__held), and a mic that is ready */
    const page = async (net, tg, hubSet, world) => { await js(`HoldenGriz.close();closeFind();closePicker(true);HoldenASL._reset();0`); W.delay = 0; W.world = world || APART; W.hub = new FakeHub(() => Date.now()); W.hub.checkS = 1; W.hub.linkS = 1; if (hubSet) hubSet(W.hub);
      await js(`(function(){ window.__sent=[]; window.__held=${JSON.stringify(W.hub.links.map(l => l.node))}; ctx={state:'running',currentTime:0,resume:function(){}}; ensureMic=function(){return Promise.resolve(true)}; releaseMic=function(){}; $('tonechk').checked=false; wantConnect=true; $('pttmode').value='hold';
        ws={readyState:1,close:function(){},send:function(s){ var m=JSON.parse(s); window.__sent.push(m); setTimeout(function(){
          if(m.cmd==='setnet'){ netAnswer(m.net); applyNet(m.net,m.net==='asl'?0:33611,m.net!=='asl'); chanGoRun(); }
          if(m.cmd==='tune'&&!m.startup){ curTG=m.tg; refreshTGUI(); setBridge(m.tg>0&&(curNet!=='asl'||!window.__held.length||window.__held.indexOf(m.tg)>=0)); } },40); }};
        myNets=['tgif','bm','holden','el','ysf','asl']; netPend=null; linkAuto='${net}'; applyNet('${net}',${tg},true); showTab('talk'); $('ptt').disabled=false; renderPtt(); window.__sent=[]; })();0`); await sleep(80); };
    const touch = async (x, y, ms) => { await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(ms || 40); await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const at = e => js(`(function(){var e=${e};if(e.id==='ptt')e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`), qb = t => `[...document.querySelectorAll('#gzask button')].find(function(b){return b.textContent===${JSON.stringify(t)}})`;
    const pic = async name => { if (!OUT) return; const { data } = await cdp('Page.captureScreenshot', { format: 'png' }), f = path.join(OUT, name + '-' + width + '.png'); fs.writeFileSync(f, Buffer.from(data, 'base64')); shots.push(f); };
    const card2 = async (hubSet, world) => { await js(`openFind();0`); await js(`HoldenASL._reset();document.querySelector('[data-fk=griz]').click()`); await until(`!/Asking your hub/.test(${hubc})`, 'the hub'); };

    for (const mode of ['hold', 'toggle']) for (const gap of [60, 140, 400]) for (const which of ['Keep the link', 'Unlink and switch']) await it(`UX1 double tap on "${which}", ${gap} ms, ${mode}`, async () => {
      await page('asl', C, pair); await js(`$('pttmode').value='${mode}';window.__held=[];doTune(${MED});0`); await until(asked); await sleep(450); const [x, y] = await at(qb(which)); await touch(x, y); await sleep(gap); await touch(x, y, 80); await sleep(250);
      assert.deepEqual((await sent()).filter(s => /ptt/.test(s)), []); assert.equal(await js('ptt||micWait'), false); });
    await it('UX1 the talk button works again at once after that', async () => { await page('asl', C, pair); await js(`doTune(${MED});0`); await until(asked); await sleep(450); await touch(...await at(qb('Keep the link'))); await sleep(650); await touch(...await at(`$('ptt')`), 200); await sleep(80); assert.deepEqual(await sent(), ['ptt:true', 'ptt:false']); });

    await it('UX2 talk while the hub is being asked, on AllStar', async () => { await page('asl', C); W.delay = 1500; await js(`doTune(${MED});0`); await sleep(300); const p = await at(`$('ptt')`); assert.equal(await js(`$('pttbig').textContent`), 'Switching\u2026'); await touch(...p, 300); await pic('33-switching-no-talk'); await until(`window.__sent.some(function(m){return m.cmd==='tune'})`); await sleep(150);
      assert.deepEqual(await sent(), ['tune:' + MED]); assert.equal(await js('curTG'), MED); await touch(...p, 200); await sleep(80); assert.deepEqual(await sent(), ['tune:' + MED, 'ptt:true', 'ptt:false']); });
    await it('UX2 held through the wait', async () => { await page('asl', C); W.delay = 1500; await js(`doTune(${MED});0`); await sleep(300); await touch(...await at(`$('ptt')`), 2500); await sleep(100); assert.deepEqual(await sent(), ['tune:' + MED]); assert.equal(await js('curTG'), MED); });
    await it('UX2 the same, from HOLDEN', async () => { await page('holden', 33611); W.delay = 1500; await js(`chanGo('asl',${MED});0`); await sleep(300); await touch(...await at(`$('ptt')`), 300); await until(`window.__sent.some(function(m){return m.cmd==='tune'})`); assert.deepEqual(await sent(), ['setnet:asl', 'tune:' + MED]); });
    await it('UX2 a foot pedal while the question is up', async () => { await page('asl', C, pair); await js(`doTune(${MED});0`); await until(asked); await js(`startPress();0`); await sleep(120); assert.deepEqual(await sent(), []); });

    const line = `$('asllinks').textContent`;
    await it('UX3 the line over the talk button, linked by his node', async () => { await page('asl', C, pair, BOTH); await until(`/145.150/.test(${line})`, 'the line'); assert.match(await js(line), /^Talking also goes out on Grizzly.* everything linked to it, through your own node\. Also on: .*Hood River 145\.150/); await sleep(200); await pic('34-where-your-voice-goes'); assert.equal(W.hub.posts().length, 0); });
    await it('UX3 nothing else behind them', async () => { await page('asl', C, pair, { [G]: 'T697840', [C]: 'T697840' }); await until(`${line}&&!/Checking/.test(${line})`); assert.ok(!/Not linked to anything else/.test(await js(line)), await js(line)); assert.match(await js(line), /Grizzly/); });
    await it('UX3 linked and unlinked in the card, back on Talk', async () => { await page('asl', C, null, BOTH); await until(`/145.150/.test(${line})`); assert.equal(await js(line), 'Talking also goes out on: Hood River 145.150, The Dalles 145.190, node 2554.', 'nothing held: as before'); pair(W.hub); await card2(); await until(`/through your own node/.test(${line})`); await tap('[data-k=unlink]'); await until(`!/your own node/i.test(${line})`); });
    await it('UX3 no hub: word for word as before', async () => { await page('asl', C, h => { h.down = true; }, { [G]: 'T697840', [C]: 'T697840' }); await until(`${line}&&!/Checking/.test(${line})`, 'the line', 6000); assert.equal(await js(line), 'Not linked to anything else right now.'); });

    await it('L2 to another network while his node links: it lets go of this node first', async () => { await page('asl', C, pair, BOTH); await until('HoldenGriz.holding()', 'the hub was heard'); await js(`localStorage.setItem('dmrptt_last_asl','${C}');setNet('tgif');0`); await sleep(200);
      assert.deepEqual(await sent(), ['tune:0', 'setnet:tgif']); assert.equal(await js(`localStorage.getItem('dmrptt_last_asl')`), String(C)); assert.equal(await js('curNet'), 'tgif'); assert.equal(posts().length, 0); });
    await it('L2 nothing linked: to another network as before', async () => { await page('asl', C); await sleep(400); await js(`setNet('tgif');0`); await sleep(200); assert.deepEqual(await sent(), ['setnet:tgif']); });
    await it('UX4 L3 less time than the hub already has', async () => {
      await open(h => { h.put(G); h.ends = h.s() + 12 * 3600; }); await tap('[data-k=link]'); await tap('[data-k=h1]'); const t = await js(card); assert.match(t, /already runs until/); assert.match(await js(`${q('[data-k=go]')}.textContent`), /^Link until \d/); await shot('35-hub-runs-longer'); const end = W.hub.ends; await tap('[data-k=go]'); await head('Linked by your node'); assert.equal(W.hub.ends, end);
      await open(h => { h.put(G); h.ends = h.s() + 2 * 3600; }); await tap('[data-k=link]'); await tap('[data-k=h1]'); assert.match(await js(`${q('[data-k=go]')}.textContent`), /^Link until/); await tap('[data-k=h4]'); assert.equal(await js(`${q('[data-k=go]')}.textContent`), 'Link for 4 hours'); assert.ok(!/already runs/.test(await js(card)));
      await open(h => { h.put(G); h.ends = h.s() + 12 * 3600; }); await tap(byText('Add a node')); await cdp('Input.insertText', { text: '41234' }); await until(`${q('.gzgo')}`); await tap('.gzgo'); await tap('.gzadd [data-k=h1]'); assert.match(await js(`${q('.gzadd [data-k=go]')}.textContent`), /^Link until/); assert.match(await js(`${q('.gzadd')}.innerText`), /already runs until/); await shot('36-add-hub-runs-longer'); });

    await it('UX5 a slow hub: asked late, keep', async () => { await page('asl', C, pair); W.delay = 3700; const t0 = Date.now(); await js(`doTune(${MED});0`); await until(`window.__sent.length`); assert.ok(Date.now() - t0 < 3600); await until(asked, 'the late question', 4000); await sleep(150); await pic('37-asked-late'); await sleep(450); W.delay = 0; await touch(...await at(qb('Keep the link'))); await sleep(200); assert.deepEqual([await sent(), await js('curTG+":"+netUp'), W.hub.posts().length], [['tune:' + MED, 'tune:' + C], C + ':true', 0]); });
    await it('UX5 a slow hub: asked late, unlink and switch; and the next tap is asked about', async () => { await page('asl', C, pair); W.delay = 3700; await js(`doTune(${MED});0`); await until(asked, 'the late question', 8000); await sleep(600); W.delay = 0; await js('window.__held=[]'); await touch(...await at(qb('Unlink and switch'))); await until(`!${QB}`); await sleep(150); assert.deepEqual([await sent(), await js('curTG+":"+netUp')], [['tune:' + MED, 'tune:' + MED], MED + ':true']);
      await page('asl', C, pair); W.delay = 3700; await js(`doTune(${MED});0`); await until(`window.__sent.length`); W.delay = 0; await js(`doTune(41234);0`); await until(asked, 'the question at the next tap', 2500); });
    await it('UX5 it says why, not "isn\u2019t answering"', async () => { await page('asl', C, pair); await card2(); await js(`HoldenGriz.close();closeFind();doTune(${MED},false,'sure');0`); await until(`curTG===${MED}`); assert.match(await js(`$('bridgewarn').textContent`), /Your node is linking Grizzly.* and Corbett.*can\u2019t go to/); await pic('38-why-refused'); });

    await it('UX6 double tap on "Extend or change the time"', async () => { await open(h => { pair(h); h.ends = h.s() + 11 * 3600; }); const e = inHub('Extend or change the time'); await js(`${e}.scrollIntoView({block:'center'})`); const [x, y] = await at(e); await touch(x, y); await sleep(120); await touch(x, y); await sleep(400); assert.equal(W.hub.posts('/extend').length, 0); assert.ok(await js(`!!${q('[data-k=x4]')}`)); await tap('[data-k=x4]'); await hub('4 h left'); assert.equal(W.hub.posts('/extend').length, 1); });

    await it('UX7 "Leave it and link": Talk is on no node afterwards', async () => { await page('asl', MED, h => { h.tuned = MED; }); await js(`localStorage.setItem('dmrptt_last_asl','${MED}')`); await card2(); await until(`${q('[data-k=link]')}`); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Leave it and link?'); assert.deepEqual(await sent(), []); await js(`window.__held=[${G},${C}]`); await tap(byText('Leave it and link')); await head('Linked by your node'); await sleep(200); assert.deepEqual([await sent(), await js('curTG')], [['tune:0'], 0]); assert.match(await js(`$('bridgewarn').textContent`), /Not linked\. Pick a node/); assert.equal(await js(`localStorage.getItem('dmrptt_last_asl')`), String(MED), 'and the last node is not forgotten'); assert.equal(await js(`!!${q('[data-k=listen]')}`), true); await sleep(700); assert.deepEqual(await sent(), ['tune:0']); });

    const CLOCK = `(function(){var d=Date.now;window.__off=0;Date.now=function(){return d()+window.__off}})();0`;
    await it('UX8 the phone wakes up with the card open', async () => { await open(pair, BOTH); await head('Linked by your node'); await js(CLOCK); W.hub.links = []; W.hub.ends = null; W.delay = 8000; await js(`window.__off=2400000;document.dispatchEvent(new Event('visibilitychange'));0`); await sleep(1000); const c = await js(`${q('.gzc')}.className`), t = await js(card); await shot('39-woke-up'); assert.ok(!/ok/.test(c) && !/^Linked by your node/.test(t), c + ' ' + t); assert.ok(await js(`${q('.gzd')}.hidden||!${q('.gzd')}.open`)); });
    await it('UX9 the screen reader is not told the minutes', async () => { await open(pair, BOTH); await head('Linked by your node'); await sleep(300); await js(CLOCK); await js(`window.__said=[];window.__drawn=0;[].forEach.call(document.querySelectorAll('#griz [role=status]'),function(e){new MutationObserver(function(){window.__said.push(e.textContent)}).observe(e,{childList:true,characterData:true,subtree:true})});window.__h=${q('.gzc h3')};0`);
      const a = await js(`(/\\(.*left\\)/.exec(${card})||[])[0]`); assert.ok(a, 'the minutes are on the card'); for (let i = 1; i < 4; i++) { W.off = i * 30000; await js(`window.__off=${i}*30000;dispatchEvent(new Event('online'));0`); await sleep(1200); } const b = await js(`(/\\(.*left\\)/.exec(${card})||[])[0]`); assert.notEqual(a, b, 'and they go down'); assert.deepEqual(await js('window.__said'), []); assert.equal(await js(`window.__h===${q('.gzc h3')}`), true, 'the card is not drawn again'); });
    const mine = errors.filter(e => /griz|asldir/i.test(e)); if (mine.length) failed.push('page errors: ' + mine.join(' | '));
    assert.equal(failed.length, 0, width + ' px, ' + failed.length + ' failed:\n  ' + failed.join('\n  ')); console.log(width + ' px: what the reviewers found: all passed');
  };
  try {
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] }); await size(H); await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await boot();
    if (part === 2) { await second(); return shots; }

    /* Find open for 4 seconds: nothing to the hub, no token asked, nothing to AllStar */
    await sleep(4000); assert.equal(W.hub.log.length + stats.length + await js('window.__tok[1]'), 0, 'opening Find alone sends nothing');
    if (OUT) { await js(`document.querySelector('[data-fk=griz]').scrollIntoView({block:'center'})`); const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, '00-find-' + width + '.png'), Buffer.from(data, 'base64')); shots.push(path.join(OUT, '00-find-' + width + '.png')); }

    /* ready -> confirm -> checking -> linking -> linked by your node */
    await open(); await head('Not linked'); assert.equal(await js(`${q('.gzd')}.open`), false, 'the phone way is folded away'); assert.ok(W.hub.log.every(x => x.method === 'GET')); await shot('01-ready');
    await tap('[data-k=link]'); await head('Link Grizzly and Corbett?'); assert.equal(posts().length, 0, 'the first tap only asks'); assert.equal(await js(`${q('[data-k=go]')}.textContent`), 'Link for 4 hours'); await shot('02-confirm');
    await tap('[data-k=h12]'); assert.equal(await js(`${q('[data-k=go]')}.textContent`), 'Link for 12 hours'); await tap('[data-k=h1]'); await tap('[data-k=go]'); await head('Checking for a loop'); assert.equal(posts().length, 1); assert.deepEqual([JSON.parse(posts()[0].text).nodes, JSON.parse(posts()[0].text).hours, JSON.parse(posts()[0].text).force], [[G, C], 1, false]);
    assert.ok(await js(`document.activeElement&&document.getElementById('griz').contains(document.activeElement)`), 'the focus stays in the card'); await shot('03-checking'); await head('Linking'); assert.ok(!(await js(`!${q('.gzd')}.hidden`)), 'no phone code meanwhile'); assert.ok(!/2 nodes linked/.test(await js(hubc)), 'nothing is called linked before it is'); await shot('04-linking');
    await head('Linked by your node'); await hub('2 nodes linked'); assert.equal(posts().length, 1); assert.ok(!(await js(`${q('.gzb')}.innerText`)).includes('*1')); assert.ok((await js(card)).includes('closing the app keeps the link')); await shot('05-linked');
    await tap(inHub('Extend or change the time')); await shot('06-change-time'); await sleep(360); await tap('[data-k=x12]'); await hub('12 h left'); assert.deepEqual(posts()[1].path, '/extend'); assert.equal(posts().length, 2);
    await js(`HoldenGriz.close()`); const quiet = W.hub.log.length; await sleep(4000); assert.equal(W.hub.log.length, quiet, 'closed = quiet'); await js(`HoldenASL._reset();document.querySelector('[data-fk=griz]').click()`); await head('Linked by your node');
    await tap('[data-k=unlink]'); await hub('Nothing linked'); assert.equal(posts().length, 3); assert.deepEqual(JSON.parse(posts()[2].text), { nodes: [G, C] });

    await open(h => { h.put(C); h.linkS = 20; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Linking'); assert.deepEqual(JSON.parse(posts()[0].text).nodes, [G], 'only the one that is missing'); await tap('[data-k=stop]'); await hub('1 node linked'); assert.deepEqual(JSON.parse(posts()[1].text), { nodes: [G] }, 'Stop leaves what was there before'); assert.equal(posts().length, 2);

    /* refusals */
    await open(h => { h.refuse.all = 'joined'; h.checkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Already joined another way'); assert.equal(await js(`!!${q('.gzc')}.querySelector('button')`), false, 'no button'); await shot('07-refused-joined');
    await open(h => { h.refuse.all = 'unknown'; h.checkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head('Link anyway?'); assert.equal(posts().length, 1); await shot('08-link-anyway'); await tap('[data-k=force]'); await head('Linked by your node'); assert.equal(posts().length, 2); assert.equal(JSON.parse(posts()[1].text).force, true);
    for (const [c, t] of [['noanswer', 'accept the link within 30 seconds'], ['cap', 'a lot of links'], ['blocked', 'do-not-link'], ['badnode', 'be linked'], ['full', '4 nodes at most'], ['off', 'switched off'], ['asterisk', 'running'], ['unregistered', 'see your node']]) { await open(h => { h.refuse.all = c; h.checkS = 0; h.linkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await head(t); if (c === 'noanswer') await shot('09-refused-noanswer'); }

    /* his app is on another node: "leave it and link?", in both cards */
    await open(h => { h.tuned = 551586; h.checkS = 0; }); await tap('[data-k=link]'); await tap('[data-k=go]'); await until(`/Your app is on .*Medford/.test(${card})`, 'its name'); await head('Leave it and link?'); assert.equal(posts().length, 1); assert.equal(W.hub.links.length, 0); await shot('25-app-on-another-node');
    await tap(byText('Leave it and link')); await head('Linked by your node'); assert.equal(posts().length, 2); assert.deepEqual([JSON.parse(posts()[1].text).leave, JSON.parse(posts()[1].text).force], [true, false]);
    await open(h => { h.tuned = C; h.checkS = 0; h.linkS = 0; }); await tap(byText('Add a node')); await cdp('Input.insertText', { text: '41234' }); await until(`${q('.gzgo')}`); await tap('.gzgo'); await until(behind); await tap(byText('Link for 4 hours')); await hub('your app is on Corbett'); await hub('Leave it and link?'); await shot('26-add-app-on-another-node'); await tap(byText('Don\u2019t link')); await until(`!/Leave it/.test(${hubc})`); assert.equal(posts().length, 1);
    /* AllStar's page shows his node on both */
    const BOTH = { ...APART, [G]: 'T551584,T697840', [C]: 'T2554,T697840' };
    await open(h => { h.down = true; }, BOTH); await head('Can\u2019t tell if they are linked'); await head('may be joined already'); assert.equal(await js(`${q('.gzd')}.hidden&&!${q('.gzc')}.querySelector('button')`), true); await shot('27-node-on-both-hub-silent');
    await open(null, BOTH); await head('isn\u2019t linking them now'); assert.equal(await js(`${q('.gzd')}.hidden&&!${q('.gzc')}.querySelector('button')`), true);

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
    await open(h => h.put(G, C), { ...APART, [G]: 'T551584,T697840', [C]: 'T2554,T697840', [K]: APART[K] + ',T2554', [J]: APART[J] + ',T551584' }); await head('Linked twice'); await shot('16-linked-twice');
    await open(h => { h.put(G, C); h.ends = h.s() + 8 * 60; }, { ...APART, [G]: 'T551584,T697840', [C]: 'T2554,T697840' }); await head('Linked by your node'); await head('8 min left'); await hub('8 min left'); await shot('17-time-nearly-over');
    W.hub.lose = '500'; W.hub.stuck = true; await tap('[data-k=unlink]'); await head('go through'); await head('Linked by your node'); assert.equal(posts().length, 1); await shot('18-unlink-failed');
    await open(h => { h.put(G, 27339); h.last = { code: 'loop', nodes: [551585], at: h.s() - 5 }; }); await hub('second way round'); await shot('19-dropped-for-a-loop');

    /* add a node: by name, by number; what is behind it; can't-tell; remove one; unlink all */
    await open(h => { h.put(G); h.checkS = 0; h.linkS = 0; }); await tap(byText('Add a node')); assert.equal(await js(`document.activeElement.id`), 'gzq'); await cdp('Input.insertText', { text: 'happy valley' }); await until(`${q('.gzgo')}`, 'search results'); assert.ok(!/does not transmit/.test(await js(`document.getElementById('griz').innerText`))); await shot('20-add-search'); const heard = stats.length;
    await js(`$('gzq').value='697840';$('gzq').dispatchEvent(new Event('input'))`); await until(`${q('.gzadd')}.innerText.includes('be linked')`); assert.equal(await js(`!!${q('.gzgo')}`), false); await js(`$('gzq').value='27339';$('gzq').dispatchEvent(new Event('input'))`); await until(`${q('.gzgo')}&&${q('.gzgo')}.innerText.includes('27339')`); assert.equal(stats.length, heard, 'typing asks AllStar nothing');
    const typed = W.hub.log.length; await js(`$('gzq').focus()`); await until('true'); await tap('.gzgo'); await until(`document.querySelector('#griz').innerText.includes('Linked behind it')||document.querySelector('#griz').innerText.includes('Not linked to anything')`, 'what is behind it'); assert.equal(posts().length, 0); await shot('21-add-picked');
    await tap(byText('Link for 4 hours')); await hub('2 nodes linked'); assert.equal(posts().length, 1); assert.deepEqual(JSON.parse(posts()[0].text).nodes, [27339]); await shot('22-added');
    await tap('[data-k=r27339]'); await hub('1 node linked'); assert.deepEqual(JSON.parse(posts()[1].text), { nodes: [27339] }); await tap(byText('Unlink all')); await hub('Nothing linked'); assert.deepEqual(JSON.parse(posts()[2].text), { all: true });
    await open(h => { h.put(G); h.refuse.all = 'unknown'; h.checkS = 0; }); await tap(byText('Add a node')); await cdp('Input.insertText', { text: '41234' }); await until(`${q('.gzgo')}`); await tap('.gzgo'); await until(behind); await tap(byText('Link for 4 hours')); await hub('Link anyway?'); await shot('23-add-unknown'); await tap(byText('Don\u2019t link')); await until(`!/Link anyway/.test(${hubc})`); assert.equal(posts().length, 1);

    /* ==== the question before AllStar is tuned. A fake socket stands in for the gateway; the page's own code and real taps do the rest ==== */
    const QB = `document.getElementById('gzask')`, sent = () => js(`window.__sent.filter(function(m){return m.cmd==='tune'||m.cmd==='setnet'}).map(function(m){return m.cmd+':'+(m.tg===undefined?m.net:m.tg)+(m.startup?'!':'')})`), TUNED = `window.__sent.some(function(m){return m.cmd==='tune'})`, asked = `${QB}&&/Switching to/.test(${QB}.innerText)`;
    const page = async (net, tg, hubSet, last) => { await js(`HoldenGriz.close();closeFind();closePicker(true);0`); W.delay = 0; W.world = APART; W.hub = new FakeHub(() => Date.now()); if (hubSet) hubSet(W.hub);
      await js(`(function(){ window.__sent=[]; localStorage.setItem('dmrptt_last_asl','${last || ''}'); chanGoS=null; netPend=null; linkAuto=''; ptt=false; micWait=false; $('chatlog').textContent=''; var t=$('toast'); if(t)t.remove(); if(FD.sheet)findSheetClose(true);
        ws={readyState:1,close:function(){},send:function(s){ var m=JSON.parse(s); window.__sent.push(m); setTimeout(function(){      // what gw answers
          if(m.cmd==='setnet'){ netAnswer(m.net); applyNet(m.net,m.net==='asl'?0:33611,m.net!=='asl'); runPendingListen(); kaGoRun(); chanGoRun(); }
          if(m.cmd==='tune'&&!m.startup){ curTG=m.tg; recentNote(curNet,m.tg); refreshTGUI(); setBridge(m.tg>0); } },40); }};
        myNets=['tgif','bm','holden','el','ysf','asl']; linkAuto='${net}'; applyNet('${net}',${tg},true); showTab('talk'); window.__sent=[]; })();0`); };
    const answer = async t => { await sleep(560);      // the page's own shield eats taps for 0.5 s after Find
      await tap(`[...document.querySelectorAll('#gzask button')].find(function(b){return b.textContent===${JSON.stringify(t)}})`); };
    const pair = h => h.put(G, C), MED = 472921, row = n => `[...document.querySelectorAll('#tglist .tgl')].find(function(b){return b.textContent.indexOf('${n}')>=0})`;
    /* every way a person can tune AllStar on this page: name, network he is on, what he does */
    const ways = [['a favourite', 'asl', `favs=[${C},${MED}];buildFavs();[...$('favs').children].slice(-1)[0].click()`], ['next favourite', 'asl', `favs=[${C},${MED}];stepFav(1)`], ['the list', 'asl', `openPicker();filterTGs();${row(MED)}.click()`],
      ['typing a number', 'asl', `openPicker();$('tgsearch').value='41234';filterTGs();${row(41234)}.click()`, 41234], ['a quick button', 'holden', `localStorage.setItem(QUICK_KEY,JSON.stringify([{net:'asl',tg:${MED}},null]));quickTap(0)`], ['a quick button on AllStar', 'asl', `quickTap(0)`],
      ['Find', 'asl', `findSheet({name:'x',ways:[{net:'asl',tg:${MED}}]});FD.sheetAt=0;findConnect(0)`], ['Find from another network', 'tgif', `findSheet({name:'x',ways:[{net:'asl',tg:${MED}}]});FD.sheetAt=0;findConnect(0)`], ['the chat command', 'asl', `chatTuneTo('asl',${MED})`], ['the chat command from another network', 'holden', `chatTuneTo('asl',${MED})`],
      ['tune here to reply', 'asl', `doTune(${MED})`], ['a recent channel', 'bm', `chanGo('asl',${MED})`]];
    const code = await js(`$('app').ownerDocument.documentElement.outerHTML.split("cmd:'tune'").length-1`); assert.equal(code, 2, 'one line of the page sends tunes (doTune), so nothing gets past the question');
    for (const [what, net, does, to = MED] of ways) {
      await page(net, net === 'asl' ? C : 33611, pair); await js(`${does};0`); await until(asked, what + ': the question'); assert.deepEqual(await sent(), [], what + ': nothing goes out before he answers');
      assert.ok((await js(`${QB}.innerText`)).startsWith('Your node is linking Grizzly and Corbett.'), what); if (what === 'a favourite') { await sleep(150); await gateShot('28-question'); }
      await answer('Keep the link'); await sleep(150); assert.deepEqual([await sent(), posts().length, await js(`!!${QB}`), await js('curNet')], [[], 0, false, net], what + ': kept');
      await js(`${does};0`); await until(asked, what); await answer('Unlink and switch'); await until(TUNED, what + ': the tune'); await sleep(120); assert.deepEqual(await sent(), net === 'asl' ? ['tune:' + to] : ['setnet:asl', 'tune:' + to], what); assert.deepEqual(posts().map(x => x.text), ['{"all":true}'], what + ': one unlink'); assert.equal(await js(`!!${QB}`), false); }
    /* the search rows of the AllStar node list */
    await page('asl', C, pair); await js(`openPicker();$('tgsearch').value='happy valley';filterTGs();0`); await until(`document.querySelector('#asldirbox .tgl')`, 'search rows'); await js(`document.querySelector('#asldirbox .tgl').click()`); await until(asked, 'a searched node'); assert.deepEqual(await sent(), []); await answer('Keep the link');
    /* no question: to a linked node, leaving AllStar, other networks, nothing linked. */
    await page('asl', C, pair); await js(`doTune(${G});0`); await until(TUNED); assert.deepEqual(await sent(), ['tune:' + G]); await js(`doTune(0);0`); assert.deepEqual(await sent(), ['tune:' + G, 'tune:0']); await js(`setNet('tgif');0`); await sleep(120); assert.equal(await js(`!!${QB}`), false); assert.equal(posts().length, 0, 'leaving AllStar unlinks nothing');
    for (const net of ['holden', 'tgif', 'bm', 'el', 'ysf']) { await page(net, 100, pair); await js(`doTune(${MED});0`); assert.deepEqual(await sent(), ['tune:' + MED], net + ': at once'); assert.equal(W.hub.log.length, 0, net + ': the hub is not asked'); }
    await page('asl', C); await js(`doTune(${MED});0`); await until(TUNED); assert.deepEqual(await sent(), ['tune:' + MED]); assert.equal(posts().length, 0);
    /* opening the AllStar tab, or the app: it never goes back to an old node over a link, and never asks */
    await page('tgif', 33611, pair, MED); await js(`setNet('asl');0`); await until(`/didn\u2019t go back/.test(($('toast')||{}).textContent)`, 'the line that says so'); assert.deepEqual(await sent(), ['setnet:asl']); assert.equal(await js(`!!${QB}`), false); await page('tgif', 33611, pair, C); await js(`setNet('asl');0`); await until(TUNED); assert.deepEqual(await sent(), ['setnet:asl', 'tune:' + C]);
    /* a tap on another network while the hub is still being asked: the newest tap counts */
    await page('tgif', 33611, pair); W.delay = 600; await js(`chanGo('asl',${MED});setTimeout(function(){setNet('bm')},100);0`); await sleep(1500); assert.deepEqual(await sent(), ['setnet:bm']); assert.equal(await js(`!!${QB}`), false);
    /* keys: the space bar doesn't talk behind it, Tab stays in it, Escape keeps the link */
    await page('asl', C, pair); await js(`window.__keys=0;document.addEventListener('keydown',function(){window.__keys++});doTune(${MED});0`); await until(asked); assert.equal(await js(`document.activeElement.id`), 'gzat', 'the heading, not a button'); const key = async (k, c, v) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: c, windowsVirtualKeyCode: v }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: c, windowsVirtualKeyCode: v }); };
    await key('Enter', 'Enter', 13); await key(' ', 'Space', 32); for (let i = 0; i < 5; i++) { await key('Tab', 'Tab', 9); assert.ok(await js(`${QB}.contains(document.activeElement)`)); } assert.equal(await js('window.__keys'), 0); await key('Escape', 'Escape', 27); assert.equal(await js(`!!${QB}`), false); assert.deepEqual([await sent(), posts().length], [[], 0]);
    /* slow and failed unlinking */
    await page('asl', C, h => { pair(h); h.stuck = true; }); await js(`doTune(${MED});0`); await until(asked); await answer('Unlink and switch'); await until(`/Unlinking/.test(${QB}.innerText)`); await sleep(120); await gateShot('29-unlinking'); W.hub.lose = '500'; await until(`/go through/.test(${QB}.innerText)`, 'the failure is said', 20000); assert.deepEqual(await sent(), []); await gateShot('30-unlink-failed-question'); await answer('Keep the link');
    /* no hub, one that says nothing, and another account: exactly as today */
    await page('asl', C, h => { h.down = true; }); await js(`doTune(${MED});0`); await until(TUNED, 'the tune', 1500); assert.deepEqual(await sent(), ['tune:' + MED]); await js(`window.__sent=[];doTune(${C});0`); assert.deepEqual(await sent(), ['tune:' + C], 'and the next one at once'); 
    await js(`HoldenGriz.close();myCall='KK7ION';0`); await page('asl', C, pair); await js(`myCall='KK7ION';doTune(${MED});0`); assert.deepEqual(await sent(), ['tune:' + MED]); assert.equal(W.hub.log.length, 0); await js(`myCall='KJ7DTS';0`);
    await boot(); await page('asl', C, pair); W.delay = 6000; const t0 = Date.now(); await js(`doTune(${MED});0`); await until(TUNED, 'the tune', 5000); assert.ok(Date.now() - t0 < 3900, 'three seconds at most'); W.delay = 0; await sleep(300); assert.equal(await js(`!!${QB}`), false);

    /* Listen here: from another network, with the app's normal tune to Corbett. Then the card says where the app is */
    await boot(); await page('holden', 33611, pair); await js(`openFind();0`); const relink = async () => { await js(`HoldenASL._reset();document.querySelector('[data-fk=griz]').click()`); await head('Linked by your node'); };
    await relink(); await shot('31-listen-here'); await tap('[data-k=listen]'); await until(TUNED); await sleep(100); assert.deepEqual(await sent(), ['setnet:asl', 'tune:' + C]); assert.equal(await js(`$('griz').hidden&&!FD.open&&curTab`), 'talk'); assert.equal(posts().length, 0);
    await js(`openFind();0`); await relink(); await js(`$('toast')&&$('toast').remove();0`); await head('The app is on Corbett now.'); assert.equal(await js(`!!${q('[data-k=listen]')}`), false); await shot('32-listening');

    /* keys: Tab stays inside, Escape goes back to Find with the focus on the button; other accounts see nothing */
    for (let i = 0; i < 30; i++) { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); assert.ok(await js(`$('griz').contains(document.activeElement)`), 'Tab stays inside'); }
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); assert.equal(await js(`$('griz').hidden&&document.activeElement.dataset.fk`), 'griz'); assert.equal(await js('FD.open'), true);
    assert.equal(await js(`(function(){var d=document.createElement('div');['KK7ION','',null].forEach(function(c){HoldenGriz.button(d,c)});return d.childNodes.length})()`), 0);
    assert.ok(stats.every(n => n !== 697840), 'our own node is never looked up'); assert.equal(await js(`$('griz').innerHTML.includes('tok-1')`), false);
    const mine = errors.filter(e => /griz|asldir/i.test(e)); assert.deepEqual(mine, []); assert.ok(outside.every(u => !/aslhub|allstarlink/.test(u)));
    console.log(width + ' px: all passed. Page errors not from this card: ' + (errors.length - mine.length) + '. Outside requests refused: ' + [...new Set(outside.map(u => new URL(u).host))].join(', '));
    return shots;
  } finally { await B.stop(); }
}
if (OUT) fs.mkdirSync(OUT, { recursive: true });
let bad = 0, all = []; for (const r of await Promise.allSettled(WIDTHS.flatMap(w => [run(w, 1), run(w, 2)]))) if (r.status === 'fulfilled') all.push(...r.value); else { bad++; console.error('FAIL', r.reason.stack || r.reason); }
site.close(); process.exitCode = bad ? 1 : 0; if (!bad) console.log('grizlink-browser: all passed');
