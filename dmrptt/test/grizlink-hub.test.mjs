// Tests for the hub half of Link repeaters: dmrptt/grizlink.js. Run from the repo root:  node dmrptt/test/grizlink-hub.test.mjs
// Offline: the hub is test/grizlink-fake.mjs and the clock is a fake one, so minutes pass in no time. Nothing is linked.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { FakeHub, G, C, HUB } from './grizlink-fake.mjs';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
(0, eval)(read('dmrptt/asldir.js')); (0, eval)(read('dmrptt/grizlink.js'));
const Z = globalThis.HoldenGriz, A = globalThis.HoldenASL, X = 551585, Y = 27587;
const real = setImmediate, settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => real(r)); };

function world() {
  const w = { t: 1766692800000, timers: [], id: 0, online: true, visible: true, tok: 'tok-1', next: 'tok-1', refresh: 0, delay: 0, rids: 0, tokens: 0 };
  w.srv = new FakeHub(() => w.t);
  w.set = (f, ms) => { w.timers.push({ id: ++w.id, at: w.t + ms, f }); return w.id; }; w.clear = id => { w.timers = w.timers.filter(x => x.id !== id); };
  w.go = async ms => { const end = w.t + ms; await settle(); for (;;) { const n = w.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]; if (!n) break; w.t = Math.max(w.t, n.at); w.clear(n.id); n.f(); await settle(); } w.t = end; };
  w.fetch = (u, o) => new Promise((ok, no) => {
    assert.ok(u.startsWith(HUB + '/') && !u.includes('?'), 'only the hub, nothing in the address: ' + u); assert.ok(!u.includes('tok-') && !(o.body || '').includes('tok-'), 'the token is in the header only');
    assert.equal(o.credentials, 'omit');
    const late = w.delay, r = w.srv.handle(o.method, u.slice(HUB.length), o.headers, o.body);
    if (o.signal) o.signal.addEventListener('abort', () => no(new Error('aborted')));
    const done = () => r ? ok({ status: r.code, json: async () => JSON.parse(JSON.stringify(r.body)) }) : no(new TypeError('Failed to fetch'));
    if (late) w.set(done, late); else done(); });
  w.hub = Z.hub({ fetch: w.fetch, token: async f => { w.tokens++; if (f) { w.refresh++; w.tok = w.next; } return w.tok; }, now: () => w.t, set: w.set, clear: w.clear, online: () => w.online, visible: () => w.visible, change: () => {}, rid: () => 'test-rid-' + (++w.rids) });
  w.v = (s, o) => ({ s, why: '', ours: false, hub: false, g: [], c: [], more: false, at: w.t, ...o });
  w.top = v => Z.top(v, w.hub.view()); w.gets = () => w.srv.log.filter(x => x.method === 'GET').length; return w;
}
const start = async f => { const w = world(); if (f) f(w); w.hub.open(); await settle(); return w; };
const noCode = o => assert.ok(!(o && o.code.startsWith('*3')), 'no phone link code: ' + (o && o.head));
let w, o, n;

/* nothing before it is opened, 20 s when quiet, nothing when closed or in the background */
w = world(); await w.go(120000); assert.equal(w.srv.log.length + w.tokens, 0, 'silent until it is opened');
w.hub.open(); await settle(); assert.equal(w.gets(), 1); await w.go(61000); assert.equal(w.gets(), 4, 'every 20 s'); assert.equal(w.srv.posts().length, 0, 'opening links nothing');
w.visible = false; await w.go(120000); assert.equal(w.gets(), 4, 'quiet in the background'); w.visible = true; w.hub.wake(); await settle(); assert.equal(w.gets(), 5, 'asks at once when he is back');
w.hub.close(); await w.go(300000); assert.equal(w.gets(), 5, 'quiet when closed'); assert.equal(w.hub.link([G, C], 4, false, 'pair'), false, 'and it can\u2019t link');

/* ready -> one tap -> checking -> linking -> linked by your node -> one tap -> off */
w = await start(); o = w.top(w.v('free')); assert.equal(o.btn, 'link'); assert.equal(o.code, '*327584');
assert.equal(w.top(null), null, 'no proof, no button'); for (const s of ['unknown', 'direct', 'hubs', 'twice']) assert.notEqual(w.top(w.v(s, { why: 'silent' })).btn, 'link', s);
assert.ok(w.hub.link([G, C], 4, false, 'pair')); assert.equal(w.hub.link([G, C], 4, false, 'pair'), false, 'a double tap is one request'); o = w.top(w.v('free')); assert.equal(o.head, 'Asking your hub\u2026'); noCode(o);
await settle(); assert.deepEqual(JSON.parse(w.srv.posts()[0].text), { rid: 'test-rid-1', nodes: [G, C], hours: 4, force: false }); o = w.top(w.v('free')); assert.equal(o.head, 'Checking for a loop\u2026'); assert.equal(o.btn, 'stop'); noCode(o);
assert.equal(w.hub.link([X], 4, false, 'hub'), false, 'one job at a time'); n = w.gets(); await w.go(3100); assert.equal(w.gets(), n + 1, 'every 3 s while it works'); assert.equal(w.top(w.v('free')).head, 'Linking\u2026');
await w.go(6000); o = w.top(w.v('free')); assert.equal(o.head, 'Linked by your node'); assert.equal(o.btn, 'unlink'); assert.equal(o.code, ''); assert.ok(o.say.join(' ').includes('tune the app to Grizzly or Corbett') && /Ends at .*left/.test(o.say.join(' '))); assert.ok(!/hubs/.test(JSON.stringify(o)));
n = w.gets(); await w.go(61000); assert.equal(w.gets(), n + 3, 'back to 20 s'); assert.equal(w.srv.posts().length, 1, 'one tap, one request');
for (const [s, t] of [['hubs', 'through the hubs'], ['direct', 'directly'], ['twice', 'directly']]) { o = w.top(w.v(s)); assert.equal(o.head, 'Linked twice: audio loop'); assert.ok(o.say[0].includes(t)); assert.equal(o.btn, 'unlink'); assert.equal(o.code, '', 'never the phone code for his own node'); }
assert.ok(w.hub.unlink([G, C], 'pair')); await settle(); assert.deepEqual(JSON.parse(w.srv.posts()[1].text), { nodes: [G, C] }); assert.equal(w.srv.posts().length, 2); assert.equal(w.top(w.v('unknown', { why: 'ours' })).head, 'Your node let go of them', 'AllStar\u2019s page runs behind');
assert.equal(w.top(w.v('free')).btn, 'link');

/* reopened while linked: it asks, and says so */
w.srv.put(G, C); w.hub.close(); w.hub.open(); assert.equal(w.hub.view().net, 'wait'); await settle(); assert.equal(w.top(null).head, 'Linked by your node');
/* reopened in the middle of a link */
w = await start(); w.hub.link([G, C], 1, false, 'pair'); await settle(); w.hub.close(); await w.go(500); w.hub.open(); await settle(); assert.equal(w.top(w.v('free')).btn, 'stop'); await w.go(12000); assert.equal(w.top(null).head, 'Linked by your node'); assert.equal(w.srv.posts().length, 1);

/* every refusal */
for (const code of ['joined', 'unknown', 'badnode', 'blocked', 'full', 'cap', 'off', 'asterisk', 'unregistered', 'noanswer', 'zzz']) for (const where of ['pair', 'hub']) {
  w = await start(x => { x.srv.refuse.all = code; }); w.hub.link(where === 'pair' ? [G, C] : [X], 4, false, where); const at = w.t; await w.go(12000);
  const j = w.hub.view().job; assert.equal(j.code, code); assert.equal(j.where, where); assert.equal(w.srv.posts().length, 1, 'a refused link is never tried again by itself');
  if (where === 'pair') { o = w.top(w.v('free', { at })); if (code === 'joined') { assert.equal(o.btn, ''); noCode(o); } else if (code === 'unknown') { assert.equal(o.btn, 'force'); noCode(o); } else { assert.equal(o.btn, 'link'); assert.ok(o.say[0].length > 20 && !o.say[0].includes('undefined')); }
    if (code === 'unknown') for (const s of ['hubs', 'direct']) assert.notEqual(w.top(w.v(s)).btn, 'force', 'proof of a link beats "link anyway"'); }
  w.hub.close(); w.hub.open(); await settle(); assert.equal(w.hub.view().job, null, 'an old refusal is not shown again');
}
/* "link anyway" is a second request with force, for the same nodes and hours, and only from his tap */
w = await start(x => { x.srv.refuse.all = 'unknown'; }); w.hub.link([G, C], 12, false, 'pair'); await w.go(6000); let j = w.hub.view().job; w.hub.link(j.nodes, j.hours, true, 'pair'); await w.go(12000);
assert.deepEqual(w.srv.posts().map(x => { const b = JSON.parse(x.text); return [b.rid, b.hours, b.force]; }), [['test-rid-1', 12, false], ['test-rid-2', 12, true]]); assert.equal(w.top(null).head, 'Linked by your node');
/* a refusal somebody else's tap got: said, but with no button */
w = await start(x => { x.srv.job = { rid: 'other-device-1', state: 'refused', code: 'unknown', nodes: [G, C], at: x.srv.s() - 5, hours: 4 }; }); assert.equal(w.top(w.v('free')).btn, ''); await w.go(130000); assert.equal(w.hub.view().job, null);

/* the answer to a link is lost: before the hub got it */
w = await start(x => { x.srv.lose = 'before'; }); w.hub.link([G, C], 4, false, 'pair'); n = w.gets(); await settle(); assert.ok(w.gets() > n || w.timers.length); await w.go(100);
assert.equal(w.srv.posts().length, 1, 'never sent again by itself'); assert.equal(w.gets(), n + 1, 'it asks at once'); assert.equal(w.hub.view().note.k, 'notgot'); assert.equal(w.top(w.v('free')).btn, 'link');
w.hub.link([G, C], 4, false, 'pair'); await settle(); assert.equal(JSON.parse(w.srv.posts()[1].text).rid, 'test-rid-1', 'the same tap again has the same id: a late first one can\u2019t link twice');
/* ... after the hub got it */
for (const how of ['after', '500']) { w = await start(x => { x.srv.lose = how; }); w.hub.link([G, C], 4, false, 'pair'); await w.go(100); assert.equal(w.srv.posts().length, 1); assert.equal(w.top(w.v('free')).head, 'Checking for a loop\u2026', how); await w.go(12000); assert.equal(w.top(null).head, 'Linked by your node'); }
/* ... and then nothing answers at all: no claim, no link code, asks every 3 s */
w = await start(x => { x.srv.lose = 'after'; }); w.hub.link([G, C], 4, false, 'pair'); w.srv.down = false; await settle(); w.srv.down = true; await w.go(10000); o = w.top(w.v('free')); assert.ok(/^(Not sure it linked|Lost contact with your hub)$/.test(o.head), o.head); noCode(o); assert.equal(o.btn, 'stop'); assert.ok(w.gets() >= 3);
w.srv.down = false; await w.go(4000); assert.equal(w.top(null).head, 'Linked by your node');
/* lost in the middle, while linking */
w = await start(); w.hub.link([G, C], 4, false, 'pair'); await w.go(3500); w.srv.down = true; await w.go(3500); o = w.top(w.v('free')); assert.equal(o.head, 'Lost contact with your hub'); noCode(o); await w.go(120000); o = w.top(w.v('free')); noCode(o); assert.notEqual(o.btn, 'link');
n = w.gets(); await w.go(60000); assert.ok(w.gets() - n <= 4, 'it slows down again'); w.srv.down = false; await w.go(21000); assert.equal(w.top(null).head, 'Linked by your node'); assert.equal(w.srv.posts().length, 1);
/* slow, and too slow: the answer that comes after 10 s counts as lost */
w = await start(); w.delay = 6000; w.hub.link([G, C], 4, false, 'pair'); await w.go(5500); assert.ok(w.top(null).say.join().includes('slow')); await w.go(1000); assert.equal(w.top(null).btn, 'stop'); w.delay = 0; await w.go(12000); assert.equal(w.top(null).head, 'Linked by your node');
w = await start(); w.delay = 60000; w.hub.link([G, C], 4, false, 'pair'); await w.go(10500); assert.equal(w.top(null).head, 'Not sure it linked'); w.delay = 0; await w.go(14000); assert.equal(w.top(null).head, 'Linked by your node'); assert.equal(w.srv.posts().length, 1);

/* an old answer to /status that comes in after a tap says nothing */
w = await start(); w.srv.put(G, C); w.hub.look(); await settle(); w.delay = 4000; w.hub.look(); await settle(); w.delay = 0; w.hub.unlink([G, C], 'pair'); await settle(); await w.go(5000); assert.deepEqual(w.hub.view().list, []); assert.equal(w.srv.posts().length, 1);

/* sign-in: a look tries once with a fresh token; a tap is not sent twice */
w = await start(x => { x.tok = 'old'; }); assert.equal(w.hub.view().net, 'ok'); assert.equal(w.refresh, 1); assert.equal(w.gets(), 2);
w = await start(); w.tok = 'old'; w.hub.link([G, C], 4, false, 'pair'); await w.go(100); assert.equal(w.srv.posts().length, 1); assert.equal(w.srv.job, null); assert.equal(w.hub.view().note.k, 'token'); assert.equal(w.refresh, 1); assert.equal(w.top(w.v('free')).btn, 'link'); w.hub.link([G, C], 4, false, 'pair'); await w.go(9000); assert.equal(w.top(null).head, 'Linked by your node');
w = await start(x => { x.tok = x.next = 'old'; }); assert.equal(w.hub.view().net, 'signin'); assert.equal(w.top(w.v('free')).btn, ''); n = w.gets(); await w.go(19000); assert.equal(w.gets(), n, 'no hammering');
w = await start(x => { x.srv.person = false; }); assert.equal(w.hub.view().net, 'denied'); assert.equal(w.top(w.v('free')).btn, '');
w = await start(); w.tok = ''; w.hub.link([G, C], 4, false, 'pair'); await w.go(100); assert.equal(w.srv.posts().length, 0); assert.equal(w.hub.view().note.k, 'nosend');

/* not available: the phone way as before, no button */
for (const f of [x => { x.srv.down = true; }, x => { x.srv.ready = false; x.srv.why = 'off'; }, x => { x.srv.ready = false; x.srv.why = 'asterisk'; }, x => { x.srv.ready = false; x.srv.why = 'unregistered'; }, x => { x.srv.ready = false; x.srv.why = 'starting'; }, x => { x.online = false; }]) {
  w = await start(f); o = w.top(w.v('free')); assert.equal(o.btn, ''); assert.equal(o.code, '*327584'); o = w.top(w.v('direct')); assert.equal(o.code, '*127584'); }
w = await start(x => { x.online = false; }); assert.equal(w.srv.log.length + w.tokens, 0, 'no signal, nothing sent');
/* unlink works when it is off */
w = await start(x => { x.srv.put(G, C); x.srv.ready = false; x.srv.why = 'off'; }); assert.equal(w.top(null).btn, 'unlink'); w.hub.unlink(null, 'hub'); await settle(); assert.deepEqual(JSON.parse(w.srv.posts()[0].text), { all: true }); assert.deepEqual(w.hub.view().list, []);

/* the hub had links, or was just used, and does not answer now: what is known, and no link code from an older "not linked" */
w = await start(x => { x.srv.put(G, C); }); w.srv.down = true; await w.go(21000); o = w.top(w.v('free')); assert.ok(o.head.startsWith('Linked by your node at ')); noCode(o); assert.equal(o.btn, '');
w = await start(x => { x.srv.put(C); }); w.srv.down = true; await w.go(21000); o = w.top(w.v('free')); noCode(o); w.hub.close(); w.hub.open(); await settle(); noCode(w.top(w.v('free'))); await w.go(330000); assert.equal(w.top(w.v('free')).code, '*327584');
w = await start(x => { x.srv.down = true; }); o = w.top(w.v('unknown', { why: 'ours', hub: true })); assert.equal(o.head, 'Linked by your node'); assert.equal(o.code, ''); assert.equal(o.btn, '');
/* two other nodes just linked by the hub can join both sides before AllStar's page shows it */
w = await start(x => { x.srv.put(X, Y); }); o = w.top(w.v('free')); assert.equal(o.btn, ''); noCode(o); await w.go(300000); o = w.top(w.v('free')); assert.equal(o.btn, 'link'); noCode(o); assert.equal(w.top(w.v('unknown', { why: 'ours' })).code, '');
w = await start(x => { x.srv.put(X, Y, 27583); x.t += 400000; }); await w.go(400000); o = w.top(w.v('free')); assert.equal(o.btn, ''); assert.ok(o.say.join(' ').includes('full'));
w = await start(x => { x.srv.put(C); }); assert.equal(w.top(w.v('free')).btn, 'link');
w = await start(x => { x.srv.put(G, C); x.srv.links[1].state = 'connecting'; }); assert.equal(w.top(null).head, 'Not linked yet'); assert.ok(w.top(null).say[0].includes('Corbett'));

/* unlinking that fails */
for (const how of ['before', '500']) { w = await start(x => { x.srv.put(G, C); x.srv.stuck = how === '500'; }); w.srv.lose = how; w.hub.unlink([G, C], 'pair'); await w.go(100); assert.equal(w.srv.posts().length, 1); assert.equal(w.hub.view().note.k, 'unlinkfail'); assert.equal(w.top(null).btn, 'unlink'); assert.equal(w.top(null).head, 'Linked by your node'); }
w = await start(x => { x.srv.put(G, C); }); w.srv.lose = 'after'; w.hub.unlink([G, C], 'pair'); await w.go(100); assert.equal(w.hub.view().note, null); assert.deepEqual(w.hub.view().list, []);
w = await start(x => { x.srv.put(G, C); x.srv.stuck = true; }); w.hub.unlink([G, C], 'pair'); await w.go(1000); assert.equal(w.top(null).head, 'Unlinking\u2026'); await w.go(15000); assert.equal(w.hub.view().note.k, 'unlinkfail');
w = await start(x => { x.srv.put(G, C); }); w.srv.down = true; w.hub.unlink([G, C], 'pair'); await w.go(4000); o = w.top(w.v('free')); assert.equal(o.head, 'Not sure it unlinked'); assert.equal(o.btn, 'unlink'); noCode(o); w.srv.down = false; assert.ok(w.hub.unlink([G, C], 'pair'), 'he can tap it again'); await w.go(4000); assert.deepEqual(w.hub.view().list, []);
/* stop in the middle, also while the link tap is still on its way: it goes out after it, never before */
w = await start(); w.hub.link([G, C], 4, false, 'pair'); await w.go(4000); w.hub.unlink([G, C], 'pair'); await w.go(100); assert.deepEqual(w.hub.view().list, []); assert.equal(w.hub.view().job, null); assert.equal(w.top(w.v('free')).btn, 'link');
w = await start(); w.delay = 2000; w.hub.link([G, C], 4, false, 'pair'); w.hub.unlink([G, C], 'pair'); await w.go(5000); w.delay = 0; await w.go(5000); assert.deepEqual(w.srv.posts().map(x => x.path), ['/link', '/unlink']); assert.deepEqual(w.hub.view().list, []); assert.equal(w.top(w.v('free')).btn, 'link');
/* busy with another job */
w = await start(); w.srv.job = { rid: 'other-device-2', state: 'checking', code: '', nodes: [X], at: w.srv.s(), hours: 4 }; w.hub.link([G, C], 4, false, 'pair'); await w.go(100); assert.equal(w.hub.view().note.k, 'busy'); assert.equal(w.top(w.v('free')).btn, ''); noCode(w.top(w.v('free')));

/* time: extend, nearly over, over. The phone's own clock may be wrong */
w = await start(x => { x.srv.put(G, C); x.srv.now = () => x.t + 3600000; x.srv.ends = x.srv.s() + 600; }); let e = Z.left(w.hub.view().ends, w.t); assert.ok(e.low && e.t.includes('(10 min left)'), e.t);
w.hub.extend(12); await settle(); assert.deepEqual(JSON.parse(w.srv.posts()[0].text), { hours: 12 }); e = Z.left(w.hub.view().ends, w.t); assert.ok(!e.low && e.t.includes('(12 h left)'), e.t);
w.srv.lose = 'before'; w.hub.extend(1); await w.go(100); assert.equal(w.hub.view().note.k, 'extfail'); w.srv.lose = 'after'; w.hub.extend(1); await w.go(100); assert.equal(w.hub.view().note, null);
await w.go(3700000); assert.equal(w.hub.view().last.code, 'time'); assert.deepEqual(w.hub.view().list, []); assert.ok(Z.left(5, 10).low); assert.ok(Z.left(3600000 * 4 - 60000, 0).t.includes('3 h 59 min left'));

/* an answer it does not understand is no answer */
for (const bad of [null, {}, { v: 2, now: 1, ready: true, links: [] }, { v: 1, now: 5, ready: 'yes', links: [] }, { v: 1, now: 5, ready: true }, { v: 1, now: 5, ready: true, links: [{ node: '551583', state: 'up' }] }, { v: 1, now: 5, ready: true, links: [{ node: G, state: '?' }] }, '<html>']) assert.equal(Z.clean(bad), null, JSON.stringify(bad));
for (const x of [2000, 2554, 27584, 551583, 2999999]) assert.ok(Z.canLink(x)); for (const x of [0, 1, 1999, 69784, 697840, 697846, 697849, 3000000, 3123456, 2554.5, '2554', NaN]) assert.ok(!Z.canLink(x), String(x));
w = await start(); assert.equal(w.hub.link([697846], 4, false, 'hub'), false); assert.equal(w.srv.posts().length, 0);

/* AllStar's public page: our hub on both repeaters, on one, one-way */
const T = { [G]: 'T551584,T697846', [C]: 'T2554,T697846', 551584: 'T551583', 2554: 'T27584' }; globalThis.fetch = async u => { const k = u.split('/').pop(); return { ok: true, json: async () => T[k] === undefined ? { stats: null } : { stats: { data: { time: String(Date.now() / 1000), nodes: T[k], linkedNodes: [] } } } }; };
const pub = async () => { A._reset(); return Z.check(k => Z.look(A, k)); };
let v = await pub(); assert.ok(v.hub && v.s === 'unknown', 'never "not linked" with our hub on both'); T[C] = 'T2554'; v = await pub(); assert.ok(!v.hub && v.s === 'free'); T[C] = 'T2554,R697846'; v = await pub(); assert.ok(!v.hub && v.s === 'unknown');
T[C] = 'T2554,T697846'; T[551584] = 'T551583,T2554'; T[2554] = 'T27584,T551584'; v = await pub(); assert.ok(v.hub && v.s === 'hubs', 'a second way round is still seen past our hub'); assert.ok(A.mine[697846]);

/* nothing the card can say has a hole in it, and a link button or link code never shows without "not linked" from AllStar and a hub out of the way */
let seed = 11, links = 0, codes = 0; const rnd = k => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 9973 % k, any = (...a) => a[rnd(a.length)];
for (let i = 0; i < 100000; i++) {
  const now = 1e12, list = [G, C, X, Y].filter(() => rnd(2)), L = {}; for (const k of list) L[k] = { up: rnd(4) > 0, since: now - any(1e4, 1e6) };
  const nodes = any([G, C], [X]), st = any('checking', 'linking', 'refused'), H = { net: any('wait', 'ok', 'ok', 'ok', 'lost', 'signin', 'denied', 'nosignal'), at: now - any(1e3, 4e5), now, touched: now - any(1e3, 1e6), ready: rnd(4) > 0, why: any('', 'off'), links: L, list, newest: list.reduce((a, k) => Math.max(a, L[k].since), 0),
    ends: rnd(2) ? now + any(-1e5, 6e5, 9e6) : 0, last: rnd(2) ? { code: any('time', 'user', 'loop'), nodes, at: now - any(1e4, 1e6) } : null, note: null, busy: false, job: null, pend: null };
  if (H.net === 'wait') { H.links = {}; H.list = []; H.ready = false; } if (H.list.length) H.touched = Math.max(H.touched, H.at);
  if (!rnd(2)) { H.job = { state: st, code: st === 'refused' ? any('joined', 'unknown', 'cap', 'noanswer') : '', nodes, at: now - 3e3, mine: !!rnd(2), hours: 4, where: nodes.length > 1 ? 'pair' : 'hub' }; H.busy = st !== 'refused'; }
  if (!rnd(4)) H.pend = { kind: any('link', 'unlink', 'extend'), nodes, all: false, where: nodes.length > 1 ? 'pair' : 'hub', lost: !!rnd(2), slow: !!rnd(2) };
  v = rnd(6) ? { s: any('free', 'free', 'direct', 'twice', 'hubs', 'unknown'), why: any('ours', 'silent', ''), ours: !!rnd(2), hub: !rnd(5), g: [], c: [], more: false, at: now - any(1e3, 1e5) } : null;
  o = Z.top(v, H); if (!o) { assert.equal(v, null); continue; }
  assert.ok(o.head && !/undefined|NaN|\[object/.test(JSON.stringify(o)), JSON.stringify(o)); const both = H.list.includes(G) && H.list.includes(C), code = o.code.startsWith('*3');
  if (o.btn === 'link' || code) { links += o.btn === 'link'; codes += code; assert.ok(v && v.s === 'free' && !H.busy && (!both || (H.net !== 'ok' && now > H.ends + 3e5)), JSON.stringify([o, H])); assert.ok(!(H.pend && ['link', 'unlink'].includes(H.pend.kind) && H.pend.where === 'pair')); }
  if (o.btn === 'link') assert.ok(H.net === 'ok' && H.ready); if (code) assert.ok(H.net === 'ok' ? H.list.length < 2 : now - H.touched >= 3e5 , JSON.stringify([o, H]));
  const stale = H.net !== 'ok' && ((H.ends && now > H.ends + 6e4) || (v && v.at > H.at + 3e5));      // no answer from the hub, and what it last said has run out
  if (both && o.code && !stale) assert.fail('a phone code while his own node links them: ' + JSON.stringify([o, H, v]));
}
assert.ok(links > 800 && codes > 800, links + ' ' + codes); console.log('grizlink-hub: all passed (100000 random moments: ' + links + ' offered the Link button, ' + codes + ' a phone link code)');
