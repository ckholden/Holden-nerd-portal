// The talk button, in a real browser: the real phone/web page and the real PC app page, with a fake gateway and Chrome's fake microphone.
// Every way an over can be interrupted has to end it: no TALKING left on the screen, no open mic, and "ptt off" sent (or the connection gone).
// Run from the repo root:  node dmrptt/test/press.test.mjs [phone|small|computer|pc]     (all side by side). Offline: nothing can reach a real gateway.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn } from 'node:child_process'; import assert from 'node:assert/strict';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml' };
const site = http.createServer((q, r) => { try { const f = path.join('.', decodeURIComponent(q.url.split('?')[0])), b = fs.readFileSync(f); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => site.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + site.address().port;

async function browser() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'press-chrome-'));
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let s = ''; p.stderr.on('data', d => { s += d; const m = /DevTools listening on (ws:\S+)/.exec(s); if (m) ok(m[1]); }); p.on('exit', () => no(new Error('Chrome stopped: ' + s))); });
  const ws = new WebSocket(url); await new Promise(r => { ws.onopen = r; }); let id = 0; const wait = {}, on = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait[d.id]; delete wait[d.id]; if (d.error) w[1](new Error(d.error.message)); else w[0](d.result); } else on.forEach(f => f(d)); };
  const send = (method, params, sessionId) => new Promise((ok, no) => { wait[++id] = [ok, no]; ws.send(JSON.stringify({ id, method, params: params || {}, sessionId })); });
  return { send, on: f => on.push(f), stop: async () => { await send('Browser.close').catch(() => 0); await new Promise(r => { if (p.exitCode !== null) r(); else { p.on('exit', r); setTimeout(r, 5000); } }); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ } } };
}
const COMPAT = `(function(){var a={onAuthStateChanged:function(){},onIdTokenChanged:function(){},isSignInWithEmailLink:function(){return false},getRedirectResult:function(){return Promise.resolve({})},setPersistence:function(){return Promise.resolve()}};var f=window.firebase={initializeApp:function(){return f},auth:function(){return a},messaging:function(){return {onMessage:function(){}}},apps:[]};f.auth.Auth={Persistence:{LOCAL:'local'}};f.auth.GoogleAuthProvider=function(){};f.messaging.isSupported=function(){return false};})();`;
const MODULES = { app: 'export const initializeApp=()=>({});', database: 'export const getDatabase=()=>({}),ref=()=>({}),push=()=>Promise.resolve();', auth: `const u={getIdToken:()=>Promise.resolve('tok')},a={currentUser:u};export const getAuth=()=>a,onAuthStateChanged=(x,f)=>{setTimeout(()=>f(u),0)},signInWithPopup=()=>Promise.reject(new Error('no')),signOut=()=>Promise.resolve();export class GoogleAuthProvider{setCustomParameters(){}}` };
/* the gateway. g.sent = every command except ping. g.quiet = do not answer setnet. g.refuse = refuse every key-up. g.voice = frames of voice received */
const GATE = `(function(){ var g=window.__gw={sent:[],voice:0,net:'holden',tg:33611,opened:0,hello:{}};
  window.WebSocket=function(u){ var s=this; s.readyState=0; s.bufferedAmount=0; if(/47824/.test(u)){ window.__pedal=s; setTimeout(function(){ s.readyState=1; if(s.onopen)s.onopen({}); },20); s.send=function(){}; s.close=function(){ s.readyState=3; if(s.onclose)s.onclose({}); }; return; }
    g.sock=s; g.opened++; s.say=function(m){ if(s.readyState===1&&s.onmessage)s.onmessage({data:JSON.stringify(m)}); }; var later=function(m){ setTimeout(function(){ s.say(m); },15); };
    s.close=function(){ if(s.readyState===3)return; s.readyState=3; g.sent.push({cmd:'closed'}); if(s.onclose)s.onclose({}); };
    s.send=function(t){ if(typeof t!=='string'){ g.voice++; return; } var m=JSON.parse(t); if(m.cmd==='ping'){ later({ev:'pong'}); return; } g.sent.push(m);
      if(m.cmd==='setnet'&&!g.quiet){ g.net=m.net; later({ev:'net',net:g.net,tg:g.tg,net_up:true}); }
      if(m.cmd==='tune'){ g.tg=m.tg; later({ev:'tuned',tg:m.tg}); }
      if(m.cmd==='ptt'&&m.on&&g.refuse)later({ev:'tgdenied',tg:g.tg,reason:'The radio link is restarting'}); };
    setTimeout(function(){ if(s.readyState||!s.onopen)return; s.readyState=1; s.onopen({}); s.say(Object.assign({ev:'hello',approved:true,call:'W7XYZ',name:'Someone',net:g.net,tg:g.tg,net_up:true,nets:['tgif','bm','pnw','holden','el','ysf','asl']},g.hello)); },20); };
  window.WebSocket.OPEN=1;
  window.__hide=function(on){ ['hidden','visibilityState'].forEach(function(k){ Object.defineProperty(document,k,{configurable:true,get:function(){ return k==='hidden'?on:(on?'hidden':'visible'); }}); }); document.dispatchEvent(new Event('visibilitychange')); };
  var gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__mics=[]; navigator.mediaDevices.getUserMedia=function(c){ return gum(c).then(function(s){ window.__mics.push(s); return s; }); };
  window.__live=function(){ return window.__mics.some(function(s){ return s.getAudioTracks().some(function(t){ return t.readyState==='live'; }); }); };
})();`;

async function run(kind) {
  const PC = kind === 'pc', phone = !PC && kind !== 'computer', [width, height] = { phone: [390, 844], classic: [390, 844], small: [320, 568], tablet: [1280, 800], tall: [800, 1280], computer: [1366, 768], pc: [1000, 720] }[kind];
  const B = await browser(), { targetId } = await B.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await B.send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (m, p) => B.send(m, p, sessionId), errors = [], failed = []; let done = 0;
  const reply = (id, body) => cdp('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(body).toString('base64') }).catch(() => 0);
  B.on(d => { if (d.sessionId !== sessionId) return;
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method !== 'Fetch.requestPaused') return; const { requestId: id, request: { url: u } } = d.params, m = /firebase-(app|auth|database)\.js$/.exec(u);
    if (u.startsWith(BASE + '/') || /^(data|blob|about):/.test(u)) cdp('Fetch.continueRequest', { requestId: id }).catch(() => 0);
    else if (m) reply(id, MODULES[m[1]]); else if (u.includes('/firebasejs/')) reply(id, u.includes('app-compat') ? COMPAT : ''); else cdp('Fetch.failRequest', { requestId: id, errorReason: 'BlockedByClient' }).catch(() => 0); });
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone }); await cdp('Emulation.setTouchEmulationEnabled', { enabled: phone }); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  let pre = ''; const boot = async () => { if (pre) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: pre }); };
  const js = async e => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(e.slice(0, 90) + ': ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const until = async (e, what, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${e})`)) return; await sleep(25); } throw new Error('never came: ' + (what || e)); };
  const talking = PC ? `document.getElementById('ptt').classList.contains('tx')` : `/TALKING/.test(document.getElementById('ptt').textContent)`, el = `document.getElementById('ptt')`;
  const last = `(__gw.sent.filter(function(m){return m.cmd==='ptt'||m.cmd==='closed'}).slice(-1)[0]||{})`, keys = `__gw.sent.filter(function(m){return m.cmd==='ptt'&&m.on}).length`;
  /* a fresh page, signed on and ready to talk */
  const start = async (o = {}) => { await boot(); const store = { hd2_pc: phone ? 'off' : 'on', hd2_tour_done: '1', hd2_pcspace: '1', hd2_pedal: '1', ...(kind === 'classic' ? { hd2_look: 'classic' } : {}), ...o.store };
    ({ identifier: pre } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear();var __s=${JSON.stringify(store)};for(var k in __s)localStorage.setItem(k,__s[k]);` + GATE + (o.gate || '') }));
    await cdp('Page.navigate', { url: BASE + (PC ? '/dmr/desktop/index.html' : '/dmrptt/index.html') + '?' + Math.random() });
    if (PC) { await until(`document.readyState==='complete'&&__gw.sock&&/Connected as/.test(document.getElementById('status').textContent)`, 'the PC page', 15000); if (o.ready !== false) await until(`!${el}.disabled`, 'ready'); return; }
    await until(`document.readyState==='complete'&&typeof connect==='function'&&typeof showTab==='function'`, 'the page', 15000);
    await js(`user={getIdToken:function(){return window.__token?window.__token():Promise.resolve('tok')}};$('signin').style.display='none';$('app').style.display='';$('tour').hidden=true;ensureAudio().then(function(){wantConnect=true;connect();})`);
    if (o.ready !== false) await until(`!${el}.disabled&&pttBlockReason()===''`, 'ready to talk'); await sleep(60); };
  /* on a small phone today's page has to be scrolled to reach the button; the new layout pins it */
  const at = () => js(`(function(){var r=${el}.getBoundingClientRect();if(r.bottom>innerHeight-60||r.top<0)${el}.scrollIntoView({block:'center',behavior:'instant'});r=${el}.getBoundingClientRect();var x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return [x,y,!!h&&(h===${el}||${el}.contains(h)),h?(h.id||h.className||h.tagName)+' '+Math.round(y):'off the screen '+Math.round(y)]})()`);
  const mouse = async (type, x, y) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  const HOW = {
    touch: { down: async () => { const [x, y, ok, by] = await at(); assert.ok(ok, 'the talk button is covered by ' + by); await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); }, up: () => cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) },
    mouse: { down: async () => { const [x, y, ok, by] = await at(); assert.ok(ok, 'the talk button is covered by ' + by); await mouse('mousePressed', x, y); }, up: async () => { const [x, y] = await at(); await mouse('mouseReleased', x, y); } },
    space: { down: () => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' }), up: () => cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }) },
    pedal: PC ? { down: () => cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F24', code: 'F24', windowsVirtualKeyCode: 135 }), up: () => cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F24', code: 'F24', windowsVirtualKeyCode: 135 }) }
      : { down: () => js(`window.__ps=(window.__ps||0)+1;window.__pt=setInterval(function(){__pedal.onmessage({data:JSON.stringify({v:1,seq:++window.__ps,pedal:'radio',held:true})})},300);__pedal.onmessage({data:JSON.stringify({v:1,seq:++window.__ps,pedal:'radio',down:true})});0`), up: () => js(`clearInterval(window.__pt);__pedal.onmessage({data:JSON.stringify({v:1,seq:++window.__ps,pedal:'radio',down:false})});0`) } };
  const say = m => js(`__gw.sock.say(${JSON.stringify(m)});0`);
  const over = async (what, micToo = true) => { await until(`!${talking}`, what + ': still says it is talking', 2500); assert.ok(await js(`${last}.cmd==='closed'||${last}.on===false`), what + ': "ptt off" was not sent');
    if (!PC && micToo) await until(`!__live()`, what + ': the microphone is still open', 1500); const v = await js('__gw.voice'); await sleep(120); assert.equal(await js('__gw.voice'), v, what + ': voice still goes out'); };
  const check = async (name, f) => { try { await f(); done++; } catch (e) { failed.push(name + ': ' + e.message.split('\n').slice(0, /under 14/.test(e.message) ? 12 : 1).join(' ')); if (phone) await HOW.touch.up().catch(() => 0); } };
  const STOP = {
    'let go': null,
    'the radio refuses the talk': () => say({ ev: 'tgdenied', tg: 33611, reason: 'The radio link is restarting' }),
    'another device changes the channel': () => say({ ev: 'tuned', tg: 9990 }),
    'another device changes the network': () => say({ ev: 'net', net: 'tgif', tg: 9990, net_up: true }),
    'the network drops': () => say({ ev: 'netstatus', up: false }),
    'the time-out': () => say({ ev: 'tot' }),
    'the Face ID lock': () => say({ ev: 'locked' }),
    'the connection closes': () => js('__gw.sock.close();0'),
    'the voice piles up in this device': () => js('__gw.sock.bufferedAmount=90000;0'),
    'the microphone is taken away': () => js(`__mics.slice(-1)[0].getAudioTracks()[0].dispatchEvent(new Event('ended'));0`),
    'the app goes to the background': () => js('__hide(true);0'),
  };
  const ways = PC ? [['mouse', 'hold'], ['space', 'hold'], ['pedal', 'hold']] : phone ? [['touch', 'hold'], ['touch', 'toggle']] : [['mouse', 'hold'], ['mouse', 'toggle'], ['space', 'hold'], ['pedal', 'hold']];
  for (const [src, mode] of ways) { const H = HOW[src], key = async () => { await H.down(); if (mode === 'toggle') await H.up(); await until(talking, 'talking', 4000); await until(`__gw.voice>0`, 'voice', 3000); };
    for (const [name, stop] of Object.entries(STOP)) await check(`${src}, ${mode}: ${name}`, async () => {
      if (name === 'the app goes to the background' && src === 'pedal' && !PC) return;      // the foot pedal is meant to work in the background; its own test is below
      await start({ store: { hd2_pttmode: mode } }); if (!PC) await js(`$('pttmode').value='${mode}';0`); await key();
      if (stop) await stop(); else if (mode === 'toggle') { await H.down(); await H.up(); } else await H.up(); await over(name);
      const n = await js(keys); if (stop && mode === 'hold') { await sleep(150); assert.equal(await js(keys), n, 'it keyed up again by itself'); await H.up(); } });
    if (!phone && src !== 'pedal') await check(`${src}, ${mode}: another window comes to the front`, async () => { await start(); if (!PC) await js(`$('pttmode').value='${mode}';0`); await key(); await js(`window.dispatchEvent(new Event('blur'));0`); await over('blur'); await H.up(); }); }

  const first = HOW[ways[0][0]];
  await check('its own channel change does not end an over', async () => { await start(); await js(PC ? `__gw.sock.send=(function(f){return function(t){f.call(this,t)}})(__gw.sock.send);selectConsoleChannel('holden',9990);0` : 'doTune(9990);0'); await first.down(); await until(talking, 'talking', 4000); await sleep(200); assert.ok(await js(talking), 'cut off by its own change'); await first.up(); await over('let go'); });
  await check('no talking while a network switches', async () => { await start(); await js('__gw.quiet=true;0'); await js(PC ? `document.getElementById('netTgif').click();0` : `setNet('tgif');0`); await first.down(); await sleep(700); assert.equal(await js(keys), 0, 'keyed up during the switch'); assert.ok(!(await js(talking)));
    if (!PC) assert.match(await js(`${el}.textContent`), /Switching/); await first.up(); await say({ ev: 'net', net: 'tgif', tg: 33611, net_up: true }); await sleep(700); assert.equal(await js(keys), 0, 'an old press keyed up later'); await first.down(); await until(talking, 'talking after the switch', 4000); await first.up(); await over('let go'); });
  await check('a tap shorter than the microphone takes to open sends nothing', async () => { await start({ gate: PC ? '' : `(function(){var f=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=function(c){return new Promise(function(r){setTimeout(r,400)}).then(function(){return f(c)})}})();` }); if (PC) return; await first.down(); await sleep(80); await first.up(); await sleep(900); assert.equal(await js(keys), 0); assert.ok(!(await js(talking)) && !(await js('__live()'))); });
  await check('a listen-only account cannot talk', async () => { await start({ gate: `__gw.hello={listen_only:true};`, ready: false }); await sleep(400);
    if (!PC) { assert.equal(await js(`${el}.offsetParent===null`), true, 'the talk button is on the screen'); await js(`startPress();0`); } else { assert.equal(await js(`${el}.disabled`), true); await HOW.space.down(); }
    await sleep(500); assert.equal(await js(keys), 0); });
  if (!PC) {
    await check('nothing opens over the talk button while on the air', async () => { await start(); await js(`$('pttmode').value='toggle';0`); await first.down(); await first.up(); await until(talking, 'talking', 4000);
      for (const f of [`openTalker({who:'W7ABC'})`, 'openNets()', 'openScan()', 'openPicker()', 'openFind()']) { await js(f + ';0'); assert.ok((await at())[2], f + ' covers the talk button'); } await first.down(); await first.up(); await over('tap to stop'); });
    await check('AllStar: hours later the app does not link a node by itself', async () => { await start(); await js(`__gw.net='asl';__gw.tg=0;curNet='asl';curTG=27584;aslOn=27584;__gw.sent=[];lastRx=Date.now()-3600000;__gw.sock.close();0`); await until('__gw.opened===2', 'the reconnect', 9000); await sleep(400); assert.deepEqual(await js(`__gw.sent.filter(function(m){return m.cmd==='tune'}).map(function(m){return m.tg})`), []); });
    await check('stopped during the sign-in: it stays stopped', async () => { await start(); await js(`__gw.sock.close();clearTimeout(reconnectT);idToken=null;window.__token=function(){return new Promise(function(r){setTimeout(function(){r('tok')},300)})};wantConnect=true;connect();goOffline();0`); await sleep(700); assert.equal(await js('__gw.opened'), 1); });
    await check('no sign-in for a moment: it tries again', async () => { await start(); await js(`__gw.sock.close();clearTimeout(reconnectT);idToken=null;backoff=300;window.__token=function(){window.__token=null;return Promise.reject(new Error('offline'))};connect();0`); await until('__gw.opened===2', 'the second try', 6000); });
    await check('tap-to-toggle is remembered, time-out Off is not', async () => { await start(); await js(`var a=$('pttmode'),b=$('totsel');a.value='toggle';a.dispatchEvent(new Event('change'));b.value='0';b.dispatchEvent(new Event('change'));0`); const s = JSON.parse(await js('JSON.stringify(localStorage)')); await start({ store: s }); assert.deepEqual(await js(`[$('pttmode').value,$('totsel').value]`), ['toggle', '120']); });
  } else {
    /* the console look (dmr/desktop/console.js): it only shows what the page says, and the talk button never moves */
    const T = s => `document.querySelector(${JSON.stringify(s)})`, pic = async n => { if (process.argv[3]) fs.writeFileSync(path.join(process.argv[3], n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
    for (const [w, h] of [[1100, 760], [760, 620], [620, 480]]) await check(`console ${w}x${h}: same talk button in every state, nothing off the window`, async () => { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await start();
      const rect = () => js(`(function(){var r=${el}.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join()})()`), r0 = await rect(), same = async n => { await sleep(80); assert.equal(await rect(), r0, n + ' moved the talk button'); await pic(`con-${w}-${n}`); };
      assert.ok(+r0.split(',')[3] >= 44, 'talk button too low: ' + r0); assert.equal(await js(`document.documentElement.scrollWidth>innerWidth||${T('.window .body')}.scrollHeight>${T('.window .body')}.clientHeight+1`), false, 'something is wider or taller than the window');
      for (const t of ['log', 'find', 'stations', 'cmd']) { await js(`${T(`#conTabs [data-c=${t}]`)}.click()`); await same(t); } await js(`${T('#conTabs [data-c=log]')}.click()`);
      const voice = `__gw.sock.onmessage({data:new Int16Array(320).buffer});0`, call = { ev: 'talker', who: 'W7ABC', name: 'Pat', qth: 'Bend', tg: 33611, net: 'holden' };
      await say(call); await js(voice); await until(`document.getElementById('rx').classList.contains('on')`, 'receiving', 1500); await same('receiving'); assert.ok(await js(`${T('#conTop .lamps')}.children[0].classList.contains('on')`), 'receive lamp'); assert.deepEqual(await js(`[].slice.call(${T('#conLog tbody tr')}.children,2).map(function(c){return c.textContent})`), ['W7ABC', 'Pat', 'now']);
      await until(`!document.getElementById('rx').classList.contains('on')`, 'the end of the call', 4000); assert.match(await js(`${T('#conLog tbody tr')}.lastChild.textContent`), /^0:0\d$/);
      await HOW.mouse.down(); await until(talking, 'talking'); await same('talking'); assert.ok(await js(`${T('#conTop .lamps')}.children[1].classList.contains('on')`), 'transmit lamp'); await HOW.mouse.up(); await over('let go');
      await say({ ev: 'net', net: 'asl', tg: 551583, net_up: true }); await same('node'); assert.match(await js(`${T('#conOut')}.textContent`), /this node and all it is linked to/); await say({ ev: 'netstatus', up: false }); await same('down'); await js('__gw.sock.close();0'); await same('offline'); assert.match(await js(`${T('#conOut')}.textContent`), /Not online/); });
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await check('console: the call log', async () => { await start(); await js(`${T('#conTabs [data-c=log]')}.click()`); await HOW.mouse.down(); await until(talking, 'talking'); await sleep(1100); await HOW.mouse.up(); await over('let go'); const r = await js(`[].map.call(document.querySelectorAll('#conLog tbody tr'),function(r){return [].map.call(r.children,function(c){return c.textContent})})`); assert.equal(r.length, 1); assert.equal(r[0][2], 'You'); assert.match(r[0][4], /^0:0[12]$/); });
    await check('console: Classic console and back', async () => { await start({ store: { dmr_console: 'classic' } }); assert.equal(await js(`!${T('#conTop')}&&!!${T('.left #consoleGrid')}`), true); await HOW.mouse.down(); await until(talking, 'talking in classic'); await HOW.mouse.up(); await over('let go'); assert.match(await js(`${T('#miConsole')}.textContent`), /Upgraded console/); });
    await check('Ctrl+F12 in a plain browser', async () => { await start(); await js(`document.getElementById('last').textContent='W7ABC';window.open=function(u){window.__open=u};document.dispatchEvent(new KeyboardEvent('keydown',{key:'F12',code:'F12',ctrlKey:true,bubbles:true}));0`); assert.match(await js('window.__open||""'), /qrz\.com\/db\/W7ABC/); });
  }
  if (!PC && kind !== 'classic') {
    /* the new look (dmrptt/look.js): the talk button is on the screen without scrolling and has the same place in every state */
    const T = s => `document.querySelector(${JSON.stringify(s)})`, how = phone ? HOW.touch : HOW.mouse, pic = async n => { if (process.argv[3]) fs.writeFileSync(path.join(process.argv[3], `look-${kind}-${n}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
    const rect = () => js(`(function(){var r=${el}.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join()})()`); let r0 = '';
    const same = async n => { await sleep(120); await pic(n); assert.equal(await rect(), r0, n + ' moved the talk button'); assert.equal(await js(`document.documentElement.scrollWidth>document.documentElement.clientWidth`), false, n + ': wider than the screen');
      assert.deepEqual(await js(`[].filter.call(document.querySelectorAll('.hdr *,#tab-talk *,#tabbar *'),function(e){if(!e.offsetParent||e.classList.contains('sr'))return false;var r=e.getBoundingClientRect(),own=[].some.call(e.childNodes,function(c){return c.nodeType===3&&c.data.trim()});return own&&r.width>2&&r.height>2&&parseFloat(getComputedStyle(e).fontSize)<14&&parseFloat(getComputedStyle(e).fontSize)>0}).map(function(e){return (e.id||e.className||e.tagName)+' '+e.textContent.trim().slice(0,20)})`), [], n + ': text under 14 px'); };
    await check('new look: same talk button in every state', async () => { await start(); r0 = await rect(); const [x, y, w, h] = r0.split(',').map(Number); assert.ok(y > 0 && y + h <= height && h >= 110 && x >= 0 && x + w <= width, 'talk button not on the screen: ' + r0); await same('idle');
      await js(`__gw.sock.onmessage({data:new Int16Array(320).buffer});0`); await say({ ev: 'talker', who: 'W7ABC', name: 'Pat', qth: 'Bend', tg: 33611, net: 'holden' }); await same('receiving'); await sleep(2600);
      await how.down(); await until(talking, 'talking'); await same('talking'); await how.up(); await over('let go');
      await say({ ev: 'net', net: 'asl', tg: 551583, net_up: true }); await same('node'); assert.match(await js(`$('laout').textContent`), /Goes out on Grizzly 147.04 \+ all it links to/); assert.match(await js(`$('lago').textContent`), /Leave/);
      await sleep(650); await js(`$('lago').click()`); await until(`curNet==='holden'&&Number(curTG)===33611`, 'Leave goes to HOLDEN'); assert.equal(await js(`$('lago').textContent`), 'Change');
      await say({ ev: 'netstatus', up: false }); await same('down'); await js('__gw.sock.close();0'); await same('offline'); });
    await check('new look: tabs, Find, channels, More', async () => { await start(); r0 = await rect(); const wide = await js('deskOn');
      for (const t of ['heard', 'texts', 'set']) { await js(`$('tb-${t}').click()`); if (wide) await same(t); else { await sleep(80); await pic(t); } }
      await js(`$('lahelp').click()`); assert.equal(await js('curTab'), 'help'); assert.ok(await js(`$('tb-set').classList.contains('on')`)); if (!wide) await js(`$('tb-talk').click()`);
      await js(`$('tb-find').click()`); await sleep(150); await pic('find'); assert.ok(await js(`FD.open&&$('tb-find').classList.contains('on')`), 'Find is open'); if (wide) { await same('find'); await how.down(); await until(talking, 'talking beside Find'); await how.up(); await over('let go beside Find'); } else await js(`$('tb-talk').click()`);
      if (!wide) assert.equal(await js('FD.open'), false); assert.ok(await js(`$('ptt').offsetParent&&$('qb3').offsetParent`));
      if (kind !== 'computer') { if (wide) await js('closeFind()'); await sleep(700); await js(`$('lago').click()`); await until(`!$('picker').hidden`, 'Change opens the channels'); await sleep(100); await pic('channels'); await js(`$('nettgif').click()`); await until(`curNet==='tgif'`, 'a network in the channel list'); await js('closePicker()'); } });
    if (kind === 'phone') { await check('new look: a listen-only account gets no talk button', async () => { await start({ gate: `window.__gw.hello={listen_only:true};`, ready: false }); await until(`document.body.classList.contains('lisonly')`, 'listen only'); await sleep(150); await pic('listenonly'); assert.equal(await js(`${el}.offsetParent===null`), true, 'the talk button shows'); assert.ok(await js(`$('qb0').offsetParent`)); });
      await check('new look: a phone on its side', async () => { await cdp('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true }); await start(); r0 = await rect(); await pic('side'); const [x, y, w, h] = r0.split(',').map(Number); assert.ok(y > 50 && y + h <= 390 && x >= 0, r0); await how.down(); await until(talking, 'talking'); await how.up(); await over('let go'); await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone }); await sleep(250); });
      await check('new look: signed out', async () => { await start(); await js(`wantConnect=false;__gw.sock.close();$('app').style.display='none';$('signin').style.display='';user=null;renderChrome();0`); await sleep(150); await pic('signedout'); assert.equal(await js(`document.documentElement.scrollWidth>innerWidth||${el}.offsetParent!==null`), false); }); }
    await check('new look: a quick channel, and back to classic', async () => { await start(); await js(`$('qb2').click()`); await until(`curNet==='asl'&&Number(curTG)===551583`, 'the third channel'); assert.equal(await js(`$('qb2').querySelector('.qn').textContent`), 'Grizzly'); await start({ store: { hd2_look: 'classic' } }); assert.equal(await js(`!$('ladock')&&$('lalook').textContent==='Use the new look'`), true); });
  }
  if (kind === 'computer') await check('the foot pedal keeps talking in the background, and stops when its helper goes quiet', async () => { await start(); await HOW.pedal.down(); await until(talking, 'talking', 4000); await js(`window.dispatchEvent(new Event('blur'));0`); await sleep(400); assert.ok(await js(talking)); await js('clearInterval(window.__pt);0'); await over('the helper went quiet'); });
  if (errors.length) failed.push('page errors: ' + [...new Set(errors.map(e => e.split('\n')[0]))].slice(0, 3).join(' | '));
  await B.stop(); console.log(`${kind}: ${done} passed, ${failed.length} failed` + failed.map(f => '\n   ' + f).join('')); return failed.length;
}
const bad = await Promise.all((process.argv[2] ? [process.argv[2]] : ['phone', 'small', 'tablet', 'tall', 'computer', 'classic', 'pc']).map(run)); site.close(); process.exitCode = bad.some(Boolean) ? 1 : 0;
if (!process.exitCode) console.log('press: all passed');
