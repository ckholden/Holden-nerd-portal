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
  const w = { t: 1766692800000, timers: [], id: 0, online: true, visible: true, tok: 'tok-1', next: 'tok-1', refresh: 0, delay: 0, rids: 0, tokens: 0, tuned: 0, kept: 0 };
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
  w.hub = Z.hub({ fetch: w.fetch, token: async f => { w.tokens++; if (f) { w.refresh++; w.tok = w.next; } return w.tok; }, now: () => w.t, set: w.set, clear: w.clear, online: () => w.online, visible: () => w.visible, change: () => {}, rid: () => 'test-rid-' + (++w.rids), tuned: () => w.tuned, name: n => 'node ' + n, node: n => { if (n) w.kept = n; return w.kept; } });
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
await w.go(6000); o = w.top(w.v('free')); assert.equal(o.head, 'Linked by your node'); assert.equal(o.btn, 'unlink'); assert.equal(o.code, ''); assert.ok(o.listen && o.say.join(' ').includes('closing the app keeps the link') && o.end > w.t && !/left|Ends at/.test(o.say.join(' ')), 'the minutes left are not in the words'); assert.ok(!/hubs/.test(JSON.stringify(o)));
n = w.gets(); await w.go(61000); assert.equal(w.gets(), n + 3, 'back to 20 s'); assert.equal(w.srv.posts().length, 1, 'one tap, one request');
for (const [s, t] of [['hubs', 'through the hubs'], ['direct', 'directly'], ['twice', 'directly']]) { o = w.top(w.v(s)); assert.equal(o.head, 'Linked twice: audio loop'); assert.ok(o.say[0].includes(t)); assert.equal(o.btn, 'unlink'); assert.equal(o.code, '', 'never the phone code for his own node'); }
assert.ok(w.hub.unlink([G, C], 'pair')); await settle(); assert.deepEqual(JSON.parse(w.srv.posts()[1].text), { nodes: [G, C] }); assert.equal(w.srv.posts().length, 2); assert.equal(w.top(w.v('unknown', { why: 'ours' })).head, 'Your node let go of them', 'AllStar\u2019s page runs behind');
assert.equal(w.top(w.v('free')).btn, 'link');

/* reopened while linked: it asks, and says so */
w.srv.put(G, C); w.hub.close(); w.hub.open(); assert.equal(w.hub.view().net, 'wait'); await settle(); assert.equal(w.top(null).head, 'Linked by your node');
/* reopened in the middle of a link */
w = await start(); w.hub.link([G, C], 1, false, 'pair'); await settle(); w.hub.close(); await w.go(500); w.hub.open(); await settle(); assert.equal(w.top(w.v('free')).btn, 'stop'); await w.go(12000); assert.equal(w.top(null).head, 'Linked by your node'); assert.equal(w.srv.posts().length, 1);

/* every refusal */
for (const code of ['joined', 'unknown', 'badnode', 'blocked', 'full', 'cap', 'off', 'asterisk', 'unregistered', 'noanswer', 'loop', 'doubt', 'keyed', 'toobig', 'pause', 'zzz']) for (const where of ['pair', 'hub']) {
  w = await start(x => { x.srv.refuse.all = code; }); w.hub.link(where === 'pair' ? [G, C] : [X], 4, false, where); const at = w.t; await w.go(12000);
  const j = w.hub.view().job; assert.equal(j.code, code); assert.equal(j.where, where); assert.equal(w.srv.posts().length, 1, 'a refused link is never tried again by itself');
  if (where === 'pair') { o = w.top(w.v('free', { at })); if (code === 'joined') { assert.equal(o.btn, ''); noCode(o); } else if (code === 'unknown') { assert.equal(o.btn, 'force'); noCode(o); } else { assert.equal(o.btn, 'link'); assert.ok(o.say[0].length > 20 && !o.say[0].includes('undefined')); }
    if (code === 'unknown') for (const s of ['hubs', 'direct']) assert.notEqual(w.top(w.v(s)).btn, 'force', 'proof of a link beats "link anyway"'); }
  w.hub.close(); w.hub.open(); await settle(); assert.equal(w.hub.view().job, null, 'an old refusal is not shown again');
}
/* the hub's loop guard (12-26): what happened, what to do; no phone code, no "Link anyway"; only a proven loop is called one. For his own tap and for the other one's */
const GUARD = { loop: 'Audio loop there right now. Nothing was linked.', doubt: 'Possible loop, so nothing was linked. Try again in 2 minutes.', keyed: 'Both sides were on the air at once, so nothing was linked. Try again in 2 minutes.', toobig: 'Too many nodes there to check for a loop. Nothing was linked.', pause: 'Your hub is waiting after the last try. Nothing was linked. Try again in 2 minutes.' };
for (const [code, text] of Object.entries(GUARD)) for (const node of [0, 697846]) for (const his of [true, false]) {
  w = await start(x => { x.srv.node = node; x.srv.refuse.all = code; if (!his) x.srv.job = { rid: 'other-device-1', state: 'refused', code, nodes: [G, C], at: x.srv.s() - 5, hours: 4, by: 'KK7ION' }; }); if (his) { w.hub.link([G, C], 4, false, 'pair'); await w.go(6000); }
  o = w.top(w.v('free')); assert.deepEqual([o.head, o.cls, o.say[0], o.btn, o.code], ['Not linked', 'warn', text, 'link', ''], code); if (code !== 'loop') assert.ok(!/^Audio loop/.test(text)); o = w.top(null); assert.equal(o.say[0], text); noCode(o);
  for (const s of ['hubs', 'direct', 'twice', 'unknown']) { o = w.top(w.v(s, { why: 'silent' })); assert.equal(o.say[0], text); noCode(o); if (node && s === 'unknown') assert.equal(o.btn, 'link', 'the page can\u2019t be read: the hub decides'); else assert.ok(!['force', 'link'].includes(o.btn), s); } }
w = await start(x => { x.srv.refuse.all = 'joined'; }); w.hub.link([G, C], 4, false, 'pair'); await w.go(6000); o = w.top(w.v('free')); assert.deepEqual([o.head, o.say, o.btn, o.code], ['Already joined another way', ['Linking again would make an audio loop.'], '', '']);
/* ended by the hub itself: the code gets through, and the pair is not called linked */
for (const code of ['loop', 'doubt', 'keyed', 'quiet']) { w = await start(x => { x.srv.node = 697846; if (code !== 'quiet') x.srv.put(G); x.srv.last = { code, nodes: code === 'quiet' ? [G, C] : [C], at: x.srv.s() - 5, by: null }; }); assert.equal(w.hub.view().last.code, code); o = w.top(w.v('free')); assert.equal(o.head, 'Not linked'); assert.equal(o.btn, 'link');
  /* after a drop for a loop, or what may be one, no phone code either for five minutes: nothing checks that way, and AllStar's page may be older than the loop. Also when the hub then has no phone to it, is not ready, or said no to a new tap */
  if (code === 'quiet') { assert.equal(o.code, '*327584'); continue; }
  noCode(o); for (const no of ['noanswer', 'cap']) { w.srv.refuse.all = no; w.hub.link([C], 4, false, 'pair'); await w.go(12000); o = w.top(w.v('free')); assert.equal(o.btn, 'link'); noCode(o); } w.srv.ready = false; w.srv.why = 'asterisk'; w.hub.look(); await settle(); noCode(w.top(w.v('free')));
  w.srv.ready = true; await w.go(300000); o = w.top(w.v('free')); assert.deepEqual([o.btn, o.code], ['link', '*327584']); }
/* what the hub has let go of stays in its list, also as `up`, until it is gone: never "linked" then, and looked at every 3 s */
for (const code of ['loop', 'doubt', 'keyed', 'time', 'user']) { w = await start(x => { x.srv.node = 697846; x.srv.put(G, C); x.srv.last = { code, nodes: code === 'time' ? [G, C] : [C], at: x.srv.s() - 1, by: null }; });
  for (const s of ['free', 'unknown', 'hubs']) { o = w.top(w.v(s)); assert.deepEqual([o.head, o.cls, o.btn], ['Unlinking\u2026', '', ''], code); noCode(o); } n = w.gets(); await w.go(3100); assert.equal(w.gets(), n + 1, 'looks again soon');
  w.srv.links = w.srv.links.filter(l => !w.srv.last.nodes.includes(l.node)); await w.go(3100); assert.equal(w.top(w.v('free', { at: w.t + 6e5 })).head, 'Not linked'); n = w.gets(); await w.go(19000); assert.equal(w.gets(), n, 'and then every 20 s');
  w.srv.links = [G, C].map(node => ({ node, state: 'up', since: w.srv.s(), by: null })); await w.go(21000); assert.equal(w.top(null).head, 'Linked by your link node', 'linked again since'); }
/* "link anyway" is a second request with force, for the same nodes and hours, and only from his tap */
w = await start(x => { x.srv.refuse.all = 'unknown'; }); w.hub.link([G, C], 12, false, 'pair'); await w.go(6000); let j = w.hub.view().job; w.hub.link(j.nodes, j.hours, true, 'pair'); await w.go(12000);
assert.deepEqual(w.srv.posts().map(x => { const b = JSON.parse(x.text); return [b.rid, b.hours, b.force]; }), [['test-rid-1', 12, false], ['test-rid-2', 12, true]]); assert.equal(w.top(null).head, 'Linked by your node');
/* a refusal somebody else's tap got: said, but with no button */
w = await start(x => { x.srv.job = { rid: 'other-device-1', state: 'refused', code: 'unknown', nodes: [G, C], at: x.srv.s() - 5, hours: 4 }; }); assert.equal(w.top(w.v('free')).btn, 'link'); await w.go(130000); assert.equal(w.hub.view().job, null);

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
w = await start(x => { x.srv.down = true; }); o = w.top(w.v('unknown', { why: 'ours', hub: true })); assert.equal(o.head, 'Can\u2019t tell if they are linked'); assert.ok(o.say[0].includes('may be joined already')); assert.equal(o.code, ''); assert.equal(o.btn, '');
/* our node on both sides on AllStar's page is never "not linked", whatever the hub says or doesn't say */
for (const f of [x => { x.srv.down = true; }, x => { x.srv.ready = false; x.srv.why = 'off'; }, () => {}, x => { x.srv.put(X); }, x => { x.online = false; }, x => { x.tok = x.next = 'old'; }]) for (const s of ['unknown', 'free']) { w = await start(f); o = w.top(w.v(s, { why: 'ours', hub: true, ours: true })); assert.equal(o.head, 'Can\u2019t tell if they are linked'); assert.equal(o.code, ''); assert.equal(o.btn, ''); }
w = await start(x => { x.srv.put(G, C); }); assert.equal(w.top(w.v('unknown', { why: 'ours', hub: true })).head, 'Linked by your node');

/* his app is on another node: the hub says which, one plain question, and a yes goes out as leave. A yes he gave stays a yes when the other question comes too */
for (const [where, nodes] of [['pair', [G, C]], ['hub', [X]]]) {
  w = await start(x => { x.srv.tuned = Y; x.srv.refuse.all = 'unknown'; }); w.hub.link(nodes, 12, false, where); await w.go(6000); let k = w.hub.view().job; assert.deepEqual([k.code, k.who, k.where], ['tuned', 'node ' + Y, where]); assert.deepEqual(w.srv.links, []); assert.equal(w.srv.posts().length, 1, 'never by itself');
  if (where === 'pair') { o = w.top(w.v('free')); assert.equal(o.head, 'Your app is on node ' + Y); assert.equal(o.btn, 'leave'); noCode(o); assert.notEqual(w.top(w.v('hubs')).btn, 'leave'); }
  w.hub.link(k.nodes, k.hours, k.force, where, true); await w.go(6000); k = w.hub.view().job; assert.deepEqual([k.code, k.leave, k.force], ['unknown', true, false]);
  w.hub.link(k.nodes, k.hours, true, where, k.leave); await w.go(12000); assert.deepEqual(w.hub.view().list, nodes); assert.equal(w.srv.tuned, 0);
  assert.deepEqual(w.srv.posts().map(x => { const b = JSON.parse(x.text); return [b.rid, b.hours, b.force, b.leave]; }), [['test-rid-1', 12, false, undefined], ['test-rid-2', 12, false, true], ['test-rid-3', 12, true, true]]); }
w = await start(x => { x.srv.tuned = C; }); w.hub.link([G, C], 4, false, 'pair'); await w.go(12000); w.tuned = C; o = w.top(null); assert.equal(o.head, 'Linked by your node', 'the app is on one of the two: it stays there'); assert.ok(!o.listen && o.say[0].includes('The app is on Corbett now.'));
w = await start(x => { x.srv.job = { rid: 'other-device-1', state: 'refused', code: 'tuned', nodes: [G, C], at: x.srv.s() - 5, hours: 4 }; x.tuned = X; }); o = w.top(w.v('free')); assert.equal(o.head, 'Not linked', 'a refusal from before the app was reopened (or from another phone) blocks nothing'); assert.equal(o.btn, 'link'); w.tuned = 0; assert.equal(w.top(w.v('free')).btn, 'link');

/* ---- the question before AllStar is tuned ---- */
const gated = async f => { const g = world(); g.said = []; g.re = []; g.held = ''; g.shown = null; g.went = []; g.able = true; if (f) f(g);
  g.gate = Z.gate({ fetch: g.fetch, token: async r => { g.tokens++; if (r) { g.refresh++; g.tok = g.next; } return g.tok; }, now: () => g.t, set: g.set, clear: g.clear, online: () => g.online, visible: () => g.visible, rid: () => 'x', show: s => { g.shown = s; }, note: k => g.said.push(k), can: () => g.able, tuned: () => g.tuned, hold: x => { g.held = x; }, retune: x => g.re.push(x) });
  g.tune = (node, auto) => { if (!g.gate.ask(node, () => g.went.push(node), auto)) g.went.push(node); return settle(); }; return g; };
/* the link stays until he says so, and the tune goes out only after they are really off */
let g = await gated(x => x.srv.put(G, C)); await g.tune(X); assert.deepEqual([g.shown.at, g.shown.node, g.shown.on, g.went.length, g.srv.posts().length], ['ask', X, [G, C], 0, 0]); await g.go(100000); assert.equal(g.went.length + g.srv.posts().length, 0, 'it waits for him');
g.srv.stuck = true; g.gate.yes(); g.gate.yes(); await settle(); assert.equal(g.shown.at, 'drop'); assert.equal(g.went.length, 0); assert.deepEqual(g.srv.posts().map(x => [x.path, x.text]), [['/unlink', '{"all":true}']], 'two taps, one request'); await g.go(4000); assert.equal(g.went.length, 0, 'still linked: no tune'); g.srv.links = []; g.srv.ends = null; await g.go(4000); assert.deepEqual(g.went, [X]); assert.equal(g.shown, null);
n = g.srv.log.length; await g.go(200000); assert.equal(g.srv.log.length, n, 'quiet afterwards'); assert.equal(g.timers.length, 0);
/* keep the link: nothing goes out */
g = await gated(x => x.srv.put(G, C)); await g.tune(X); g.gate.no(); await g.go(60000); assert.deepEqual([g.went, g.srv.posts().length, g.shown, g.said], [[], 0, null, ['kept']]); g.gate.yes(); g.gate.no(); await settle(); assert.equal(g.srv.posts().length, 0);
/* to a node that is linked, or with nothing linked, or away from AllStar: no question */
g = await gated(x => x.srv.put(G, C)); await g.tune(C); assert.deepEqual([g.went, g.shown, g.srv.log.length], [[C], null, 1]); await g.tune(0); assert.deepEqual([g.went, g.srv.log.length], [[C, 0], 1], 'leaving asks nobody'); 
g = await gated(); await g.tune(X); assert.deepEqual([g.went, g.shown], [[X], null]);
g = await gated(x => x.srv.put(G, C)); await g.tune(X); g.srv.stuck = true; g.srv.step = () => {}; g.srv.ends = null; g.gate.yes(); await g.go(5000); assert.deepEqual([g.went, g.shown.at], [[], 'drop'], 'still being dropped (no end any more): the relay would refuse, so it waits'); g.srv.links = []; await g.go(3000); assert.deepEqual(g.went, [X]);
/* while the hub is still making the link */
g = await gated(x => { x.srv.job = { rid: 'job-rid-1', state: 'linking', code: '', nodes: [G, C], at: x.srv.s(), hours: 4 }; }); await g.tune(X); assert.deepEqual(g.shown.on, [G, C]); assert.equal(g.went.length, 0); g.gate.yes(); await g.go(4000); assert.deepEqual(g.went, [X]);
/* no hub, no sign-in, no person, nonsense, no signal: the tune goes ahead, and for a minute nobody is asked again */
for (const f of [x => { x.srv.down = true; }, x => { x.srv.handle = () => ({ code: 404, body: {} }); }, x => { x.srv.handle = () => ({ code: 200, body: '<html>' }); }, x => { x.tok = x.next = 'old'; }, x => { x.tok = ''; }, x => { x.srv.person = false; }]) { g = await gated(f); let calls = 0; const hh = g.srv.handle.bind(g.srv); g.srv.handle = (...a) => { calls++; return hh(...a); };
  await g.tune(X); assert.deepEqual([g.went, g.shown], [[X], null]); const c1 = calls; await g.tune(Y); assert.deepEqual([g.went, calls], [[X, Y], c1], 'no second look'); await g.go(61000); await g.tune(X); assert.equal(g.went.length, 3); assert.ok(calls > c1 || !g.tok); assert.equal(g.timers.length, 0); }
g = await gated(x => { x.online = false; }); await g.tune(X); assert.deepEqual([g.went, g.srv.log.length], [[X], 0]);
g = await gated(x => { x.srv.put(G, C); x.delay = 9000; }); await g.tune(X); assert.equal(g.went.length, 0); await g.go(3100); assert.deepEqual(g.went, [X], '3 seconds at most'); assert.deepEqual([g.shown, g.held], [null, ''], 'and then he can talk again');
/* UX5: ... but the look runs on: the relay had to refuse that tune, so he is asked then. His yes tunes again, his no goes back to the linked node he was on */
await g.go(6000); assert.deepEqual([g.shown.at, g.shown.on, g.went, g.held, g.srv.posts().length], ['ask', [G, C], [X], 'ask', 0]); g.delay = 0; g.gate.yes(); await g.go(200); assert.deepEqual([g.went, g.re, g.shown, g.held, g.srv.posts().length], [[X], [X], null, '', 1]);
for (const [was, re, said] of [[C, C, 'back'], [0, 0, 'none'], [Y, 0, 'none']]) { g = await gated(x => { x.srv.put(G, C); x.delay = 4000; x.tuned = was; }); await g.tune(X); await g.go(4200); g.gate.no(); assert.deepEqual([g.went, g.re, g.said, g.srv.posts().length], [[X], [re], [said], 0]); assert.equal(g.timers.length, 0); }
/* slow is no reason to stop asking; no answer at all is */
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; }); await g.tune(X); await g.go(3100); g.delay = 0; await g.tune(Y); assert.deepEqual([g.went, g.shown.node], [[X], Y], 'the next tap is asked about at once'); g.gate.no();
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; }); await g.tune(X); await g.go(4200); g.gate.no(); g.delay = 0; await g.tune(Y); assert.equal(g.shown.node, Y);
g = await gated(x => { x.delay = 60000; }); await g.tune(X); await g.go(15000); n = g.srv.log.length; await g.tune(Y); assert.deepEqual([g.went, g.srv.log.length, g.timers.length <= 1], [[X, Y], n, true]);
/* late, and: nothing linked, he left AllStar meanwhile, a newer tap, the app by itself, still changing network */
g = await gated(x => { x.delay = 4000; }); await g.tune(X); await g.go(9000); assert.deepEqual([g.went, g.re, g.shown, g.timers.length], [[X], [], null, 0]);
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; }); await g.tune(X); await g.go(3500); await g.tune(0); await g.go(9000); assert.deepEqual([g.went, g.shown, g.re], [[X, 0], null, []]);
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; }); await g.tune(X, true); await g.go(5000); assert.deepEqual([g.went, g.re, g.said, g.shown], [[X], [0], ['auto'], null]);
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; x.able = false; }); await g.tune(X); await g.go(6000); assert.equal(g.shown, null); g.able = true; await g.go(1100); assert.equal(g.shown.at, 'ask'); g.gate.no();
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; x.able = false; }); await g.tune(X); await g.go(30000); assert.deepEqual([g.shown, g.said, g.timers.length], [null, ['refused'], 0]);
/* the tune leads to another "before(0)" (the page changes network): the look still runs on */
g = await gated(x => { x.srv.put(G, C); x.delay = 4000; }); g.gate.ask(X, () => { g.went.push(X); g.gate.ask(0); }); await g.go(5000); assert.deepEqual([g.went, g.shown && g.shown.at], [[X], 'ask']);
/* UX2: no talking from the tap until the tune is out */
g = await gated(x => { x.delay = 1000; }); g.tune(X); await settle(); assert.equal(g.held, 'look'); await g.go(1100); assert.deepEqual([g.went, g.held], [[X], '']);
g = await gated(x => { x.srv.put(G, C); }); await g.tune(X); assert.equal(g.held, 'ask'); g.srv.stuck = true; g.gate.yes(); await settle(); assert.equal(g.held, 'drop'); g.srv.links = []; await g.go(4000); assert.deepEqual([g.went, g.held], [[X], '']);
/* the newest tap counts, and only once */
g = await gated(x => { x.delay = 1000; }); g.tune(X); await g.go(200); g.tune(Y); await g.go(5000); assert.deepEqual(g.went, [Y]); g.tune(X); await g.go(200); g.tune(0); await g.go(5000); assert.deepEqual(g.went, [Y, 0], 'he left AllStar meanwhile');
/* the app going back to its last node by itself: no question, no tune, a line that says so */
g = await gated(x => x.srv.put(G, C)); await g.tune(X, true); assert.deepEqual([g.went, g.shown, g.said, g.srv.posts().length], [[], null, ['auto'], 0]); await g.tune(C, true); assert.deepEqual(g.went, [C]); await g.tune(X); await g.tune(Y, true); assert.equal(g.shown.node, X, 'and it never takes his question away');
/* unlinking fails: said, still linked, not switched; again; lost in the middle; can\u2019t switch now */
g = await gated(x => x.srv.put(G, C)); await g.tune(X); g.srv.lose = '500'; g.srv.stuck = true; g.gate.yes(); await g.go(3500); assert.deepEqual([g.shown.at, g.shown.bad, g.went.length], ['ask', true, 0]); g.srv.stuck = false; g.gate.yes(); await g.go(200); assert.deepEqual(g.went, [X]); assert.equal(g.srv.posts().length, 2);
g = await gated(x => x.srv.put(G, C)); await g.tune(X); g.srv.down = true; g.gate.yes(); await g.go(8000); assert.deepEqual([g.shown.at, g.shown.lost, g.went.length], ['drop', true, 0]); g.gate.no(); assert.deepEqual([g.shown, g.said], [null, ['left']]); await g.go(9000); assert.equal(g.went.length, 0);
g = await gated(x => { x.srv.put(G, C); x.able = false; }); await g.tune(X); g.gate.yes(); await settle(); assert.deepEqual([g.srv.posts().length, g.said, g.shown.at], [0, ['cant'], 'ask'], 'never unlinks for a switch that can\u2019t follow');
/* the time ran out while he was thinking */
g = await gated(x => { x.srv.put(G, C); x.srv.ends = x.srv.s() + 10; }); await g.tune(X); await g.go(25000); g.gate.yes(); await settle(); assert.deepEqual([g.went, g.srv.posts().length], [[X], 0]);
/* ---- what his node links, for the line over the talk button (UX3) ---- */
const holding = async f => { const g = world(); g.changed = 0; if (f) f(g); g.h = Z.holds({ fetch: g.fetch, token: async () => { g.tokens++; return g.tok; }, now: () => g.t, set: g.set, clear: g.clear, online: () => g.online, visible: () => g.visible, rid: () => 'x', held: () => { g.changed++; }, node: n => { if (n) g.kept = n; return g.kept; } }); return g; };
g = await holding(x => x.srv.put(G, C)); assert.equal(g.srv.log.length, 0); assert.deepEqual(await g.h.ask(C), { nodes: [G], sure: true }); assert.deepEqual([g.changed, g.timers.length], [1, 0]); assert.deepEqual(await g.h.ask(G), { nodes: [C], sure: true }); assert.equal(await g.h.ask(X), null); assert.equal(g.srv.log.length, 1, 'one look for all of them'); assert.equal(g.srv.posts().length, 0);
await g.go(50000); g.srv.down = true; assert.deepEqual(await g.h.ask(C), { nodes: [G], sure: false }, 'the hub is silent: what is known, as a maybe'); assert.deepEqual(g.h.list(), [G, C]); await g.go(4 * 3600000 + 61000); assert.deepEqual(g.h.list(), [], 'the time has run out'); assert.equal(await g.h.ask(C), null);
g = await holding(x => { x.srv.down = true; }); assert.equal(await g.h.ask(C), null); for (let i = 0; i < 9; i++) { await g.go(60000); assert.equal(await g.h.ask(C), null); } assert.equal(g.srv.log.length, 1, 'no hub: not asked every minute'); await g.go(61000); await g.h.ask(C); assert.equal(g.srv.log.length, 2);
g = await holding(x => { x.srv.put(G, C); x.delay = 9000; }); let got = 1; g.h.ask(C).then(x => { got = x; }); await g.go(2900); assert.equal(got, 1); await g.go(200); assert.equal(got, null, '3 seconds at most'); await g.go(20000); assert.equal(g.timers.length, 0);
const R1 = { ok: true, partial: false, ears: [], links: [{ node: 2554, call: 'N7LF', freq: '', city: '', two: true }, { node: 27583, call: 'N7LF', freq: '145.150', city: 'Hood River, Oregon', two: true }] }, R0 = { ok: true, partial: false, ears: [], links: [] }, HG = { names: 'Grizzly 147.040', many: false, sure: true };
assert.equal(A.sentence(R1, HG), 'Talking also goes out on Grizzly 147.040 and everything linked to it, through your own node. Also on: ' + A.sentence(R1).slice('Talking also goes out on: '.length));
assert.equal(A.sentence(R0, HG), 'Talking also goes out on Grizzly 147.040 and everything linked to it, through your own node. Nothing else is linked to this node.');
assert.ok(A.sentence({ ...R0, partial: true }, HG).endsWith('No other two-way links seen, but the check was incomplete.')); assert.ok(A.sentence({ ok: false }, HG).startsWith('Talking also goes out on Grizzly')); assert.ok(A.sentence(R1, { names: 'Grizzly and X', many: true, sure: false }).startsWith('Your own node may be linking Grizzly and X here, so talking may go out there too. Also on: '));
assert.equal(A.sentence(R0), 'Not linked to anything else right now.', 'without a hub: word for word as before');
/* UX7: "leave it and link" is done: said once, so the app can go off the node it left. Never for a plain link */
w = world(); w.off = []; w.srv.tuned = Y; w.hub = Z.hub({ fetch: w.fetch, token: async () => 'tok-1', now: () => w.t, set: w.set, clear: w.clear, online: () => true, visible: () => true, change: () => {}, rid: () => 'test-rid-' + (++w.rids), tuned: () => Y, left: x => w.off.push(x) }); w.hub.open(); await settle();
w.hub.link([G, C], 4, false, 'pair'); await w.go(6000); assert.equal(w.hub.view().job.code, 'tuned'); w.hub.link([G, C], 4, false, 'pair', true); await w.go(4000); assert.deepEqual(w.off, [], 'not before it is done'); await w.go(60000); assert.deepEqual(w.off, [[G, C]]); w.hub.unlink(null, 'hub'); await w.go(100); w.hub.link([G, C], 4, false, 'pair'); await w.go(12000); assert.equal(w.off.length, 1);
/* UX8: the phone slept: an old answer is never shown as current */
w = await start(x => { x.srv.put(G, C); }); w.visible = false; await w.go(40 * 60000); o = w.top(null); assert.deepEqual([o.cls, o.head, o.btn], ['', 'Checking\u2026', 'unlink']); noCode(w.top(w.v('free'))); w.srv.links = []; w.srv.ends = null; w.visible = true; w.delay = 8000; w.hub.wake(); await w.go(7000); assert.equal(w.top(null).head, 'Checking\u2026'); await w.go(1100); assert.notEqual((w.top(w.v('free')) || {}).head, 'Checking\u2026');
w = await start(x => { x.srv.put(G, C); }); for (let i = 0; i < 100; i++) { await w.go(3000); assert.equal(w.top(null).cls, 'ok', 'looked at all the time it is never old'); }
/* UX9: the end time stands still while answers are slow, and the words are the same from minute to minute */
w = await start(x => { x.srv.put(G, C); }); const words1 = JSON.stringify([w.top(null).say, Z.left(w.hub.view().ends, w.t).at]); for (let i = 0; i < 60; i++) { w.delay = (i % 4) * 450; await w.go(20000); o = w.top(null); assert.equal(JSON.stringify([o.say, Z.left(o.end, w.t).at]), words1); }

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
e = Z.left(3600000 * 4 - 60000, 0, true); assert.ok(/^Ends at .* \(3 h 59 min left\), or after 30 quiet minutes\.$/.test(e.t) && /^Ends at [^(]*, or after 30 quiet minutes\.$/.test(e.at), e.t); e = Z.left(3600000 * 4, 0); assert.ok(!/quiet/.test(e.t + e.at) && e.t.endsWith('(4 h left).'), 'tonight\u2019s hub has no such limit: ' + e.t); assert.ok(!/quiet/.test(Z.left(5, 10, true).t));

/* an answer it does not understand is no answer */
for (const bad of [null, {}, { v: 2, now: 1, ready: true, links: [] }, { v: 1, now: 5, ready: 'yes', links: [] }, { v: 1, now: 5, ready: true }, { v: 1, now: 5, ready: true, links: [{ node: '551583', state: 'up' }] }, { v: 1, now: 5, ready: true, links: [{ node: G, state: '?' }] }, '<html>']) assert.equal(Z.clean(bad), null, JSON.stringify(bad));
for (const x of [2000, 2554, 27584, 551583, 2999999]) assert.ok(Z.canLink(x)); for (const x of [0, 1, 1999, 69784, 697840, 697846, 697849, 3000000, 3123456, 2554.5, '2554', NaN]) assert.ok(!Z.canLink(x), String(x));
w = await start(); assert.equal(w.hub.link([697840], 4, false, 'hub'), false); assert.equal(w.srv.posts().length, 0);

/* AllStar's public page: our hub on both repeaters, on one, one-way */
const T = { [G]: 'T551584,T697840', [C]: 'T2554,T697840', 551584: 'T551583', 2554: 'T27584' }; globalThis.fetch = async u => { const k = u.split('/').pop(); return { ok: true, json: async () => T[k] === undefined ? { stats: null } : { stats: { data: { time: String(Date.now() / 1000), nodes: T[k], linkedNodes: [] } } } }; };
const pub = async () => { A._reset(); return Z.check(k => Z.look(A, k)); };
let v = await pub(); assert.ok(v.hub && v.s === 'unknown', 'never "not linked" with our hub on both'); T[C] = 'T2554'; v = await pub(); assert.ok(!v.hub && v.s === 'free'); T[C] = 'T2554,R697840'; v = await pub(); assert.ok(!v.hub && v.s === 'unknown');
T[C] = 'T2554,T697840'; T[551584] = 'T551583,T2554'; T[2554] = 'T27584,T551584'; v = await pub(); assert.ok(v.hub && v.s === 'hubs', 'a second way round is still seen past our hub'); assert.ok(A.mine[697840]);

/* ==== the hub on a node of its own, 697846 (hub/API.md), and who did it ==== */
const OWN = 697846, own = f => start(x => { x.srv.node = OWN; if (f) f(x); });
w = await start(); assert.deepEqual([w.hub.view().node, w.hub.view().own, w.kept], [697840, false, 697840], 'no node in the answer = tonight\u2019s hub');
w = await own(); assert.deepEqual([w.hub.view().node, w.hub.view().own, w.kept], [OWN, true, OWN]); w.hub.close(); assert.equal(w.hub.view().own, true, 'and it is known while nobody asks');
/* the app is on some other node: no word about it, one tap links, and the app is not moved */
w.tuned = w.srv.tuned = Y; w.hub.open(); await settle(); w.hub.link([G, C], 4, false, 'pair'); await w.go(12000); o = w.top(null); assert.equal(o.head, 'Linked by your link node'); assert.deepEqual(o.say, ['Talk on either one and you are heard on both.', 'The app stays free: change channel or close it, the link stays on.']); assert.ok(o.listen); assert.equal(w.srv.tuned, Y); assert.ok(!('leave' in JSON.parse(w.srv.posts()[0].text)));
w.tuned = C; o = w.top(null); assert.ok(!o.listen && o.say[0].includes('The app is on Corbett now.')); w.hub.unlink([G, C], 'pair'); await settle(); assert.equal(w.top(w.v('unknown', { why: 'ours' })).head, 'Your link node let go of them'); assert.ok(w.top(w.v('unknown', { why: 'ours' })).say[0].startsWith('That was at '));
/* by the other one: said; by himself, or not known: not said. Either may unlink */
w = await own(x => { x.srv.you = 'KK7ION'; x.srv.put(G, C); x.srv.you = 'KJ7DTS'; }); assert.ok(w.top(null).say.includes('KK7ION linked them.')); assert.equal(w.hub.view().links[G].by, 'KK7ION'); w.srv.links[1].by = 'KJ7DTS'; w.hub.look(); await settle(); assert.ok(w.top(null).say.includes('KK7ION linked Grizzly.')); w.srv.links[0].by = 'KJ7DTS'; w.srv.links[1].by = null; w.hub.look(); await settle(); assert.ok(!/KK7ION|KJ7DTS|null/.test(JSON.stringify(w.top(null))));
w.hub.unlink([G, C], 'pair'); await settle(); assert.deepEqual([w.hub.view().list, w.hub.view().last.by], [[], '']);
w = await own(x => { x.srv.you = 'KK7ION'; x.srv.last = { code: 'user', nodes: [G, C], at: x.srv.s() - 5, by: 'KJ7DTS' }; }); assert.ok(w.top(w.v('unknown', { why: 'ours' })).say[0].startsWith('KJ7DTS unlinked them at '));
w = await own(x => { x.srv.job = { rid: 'other-device-1', state: 'linking', code: '', nodes: [G, C], at: x.srv.s(), hours: 4, by: 'KK7ION' }; }); o = w.top(null); assert.deepEqual([o.head, o.say[0], o.btn], ['Linking\u2026', 'KK7ION is linking them.', 'stop']);
for (const bad of ['<b>', 'kk7ion', 7, 'X'.repeat(9), {}]) { w = await own(x => { x.srv.put(G, C); for (const l of x.srv.links) l.by = bad; }); assert.equal(w.hub.view().net, 'ok'); assert.ok(!w.top(null).say.join().includes('linked them')); }
for (const bad of [0, 1, '697846', 551583, 697850, null]) assert.equal(Z.clean({ v: 1, node: bad, now: 5, ready: true, links: [] }), null, 'a hub on a node that is not ours: ' + bad);
/* a tune is never in its way. Only a page that doesn\u2019t know yet asks once, and goes on by itself */
g = await gated(x => { x.srv.node = OWN; x.srv.put(G, C); }); await g.tune(X); assert.deepEqual([g.went, g.shown, g.said, g.held, g.srv.log.length, g.timers.length], [[X], null, [], '', 1, 0]);
g = await gated(x => { x.srv.node = OWN; x.srv.put(G, C); x.delay = 4000; }); await g.tune(X); await g.go(9000); assert.deepEqual([g.went, g.re, g.shown, g.said, g.timers.length], [[X], [], null, [], 0]);
g = await gated(x => { x.srv.node = OWN; x.srv.put(G, C); }); await g.tune(X, true); assert.deepEqual([g.went, g.said], [[X], []], 'the app may go back to its last node by itself');
/* known(): what was seen, nobody is asked; within = not older than */
g = await holding(x => { x.srv.node = OWN; x.srv.put(G, C); }); assert.equal(g.h.known(C), null); await g.h.ask(C); n = g.srv.log.length; assert.deepEqual(g.h.known(C, 300000), { nodes: [G], sure: true }); await g.go(60000); assert.deepEqual(g.h.known(C, 300000), { nodes: [G], sure: false }); await g.go(240000); assert.equal(g.h.known(C, 300000), null); assert.equal(g.srv.log.length, n);
/* the very first question of a page that doesn't know the hub yet: nobody waits for it, so a slow answer counts, a lost one is asked again after 30 s, a 403 after 10 minutes */
g = await holding(x => { x.srv.node = OWN; x.delay = 9000; }); let done1 = 0; g.h.ask(0, true).then(() => { done1 = 1; }); await g.go(8900); assert.equal(done1, 0); await g.go(200); assert.deepEqual([done1, g.kept, g.srv.log.length, g.timers.length], [1, OWN, 1, 0], 'a slow answer counts');
g = await holding(x => { x.srv.node = OWN; x.srv.down = true; }); await g.h.ask(0, true); await g.go(20000); await g.h.ask(0, true); assert.equal(g.srv.log.length, 1); g.srv.down = false; await g.go(11000); await g.h.ask(0, true); assert.deepEqual([g.kept, g.srv.log.length], [OWN, 2], 'a lost answer is asked again');
g = await holding(x => { x.srv.person = false; }); for (let i = 0; i < 10; i++) { await g.h.ask(0, true); await g.go(59000); } assert.equal(g.srv.log.length, 1, 'a no counts for 10 minutes'); await g.go(11000); await g.h.ask(0, true); assert.equal(g.srv.log.length, 2);
g = await holding(x => { x.srv.node = OWN; x.delay = 1e9; }); done1 = 0; g.h.ask(0, true).then(() => { done1 = 1; }); await g.go(21000); assert.deepEqual([done1, g.timers.length], [1, 1], 'and it never hangs (the one timer left is the slow server\u2019s)');
/* a hub on its own node that does not answer: the other one may have linked them, and AllStar's page runs behind. No "Not linked", no link code. Tonight's hub: as in hd2.28 */
w = world(); w.kept = w.srv.node = OWN; w.srv.down = true; w.delay = 500; w.hub.open(); await settle(); o = w.top(w.v('free')); assert.deepEqual([o.head, o.btn, o.code], ['Checking\u2026', '', '']); await w.go(600); assert.equal(w.hub.view().net, 'lost'); o = w.top(w.v('free')); assert.deepEqual([o.head, o.btn, o.code], ['Can\u2019t tell if they are linked', '', '']); assert.ok(/may be linking them/.test(o.say[0]) && /by phone/.test(o.say[1]));
w.srv.down = false; w.srv.you = 'KK7ION'; w.srv.put(G, C); w.srv.you = 'KJ7DTS'; await w.go(21000); assert.equal(w.top(w.v('free')).head, 'Linked by your link node'); w.srv.links = []; w.srv.ends = null; await w.go(400000); o = w.top(w.v('free')); assert.deepEqual([o.btn, o.code], ['link', '*327584'], 'it answers: as before');
w = world(); w.srv.down = true; w.hub.open(); await settle(); assert.deepEqual([w.top(w.v('free')).head, w.top(w.v('free')).code], ['Not linked', '*327584'], 'tonight\u2019s hub');
/* back on tonight's hub, but this device still remembers 697846, and the hub is silent: 697840 on both is thrown away as a dead end, and still nobody says "Not linked" */
A._reset(); const page840 = { [G]: 'T697840', [C]: 'T697840' }; globalThis.fetch = async u => ({ ok: true, json: async () => ({ stats: { data: { time: String(Date.now() / 1000), nodes: page840[u.split('/').pop()] || '', linkedNodes: [] } } }) });
w = world(); w.kept = OWN; w.srv.down = true; w.hub.open(); await settle(); const v840 = await Z.check(k => Z.look(A, k, w.kept)); v840.at = w.t; assert.equal(v840.s, 'free'); o = w.top(v840); assert.deepEqual([o.head, o.btn, o.code], ['Can\u2019t tell if they are linked', '', '']);
/* the line says whose node it is */
assert.equal(A.sentence(R0, { ...HG, own: true }), 'Talking also goes out on Grizzly 147.040 and everything linked to it, through your link node. Nothing else is linked to this node.'); assert.ok(A.sentence(R0, { ...HG, own: true, sure: false }).startsWith('Your link node may be linking Grizzly 147.040 here, '));
/* the line: the link node on AllStar\u2019s page, for everybody */
const RJ = { ...R1, join: true }, J0 = { ...R0, join: true }; assert.equal(A.sentence(RJ), A.sentence(R1) + ' Our own link node is on there too, so talking may go out on more repeaters.'); assert.equal(A.sentence(J0), 'Our own link node is on there, so talking may go out on more repeaters.'); assert.equal(A.sentence(RJ, HG), A.sentence(R1, HG)); assert.equal(A.sentence(J0, HG), A.sentence(R0, HG));

/* nothing the card can say has a hole in it, and a link button or link code never shows without "not linked" from AllStar and a hub out of the way */
let seed = 11, links = 0, codes = 0; const rnd = k => { let x = seed = seed + 0x6d2b79f5 | 0; x = Math.imul(x ^ x >>> 15, x | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61); return ((x ^ x >>> 14) >>> 0) % k; }, any = (...a) => a[rnd(a.length)];
let blinds = 0;
for (let i = 0; i < 100000; i++) {
  const now = 1e12, list = [G, C, X, Y].filter(() => rnd(2)), L = {}; for (const k of list) L[k] = { by: any('', '', 'KK7ION'), up: rnd(4) > 0, since: now - any(1e4, 1e6) };
  const nodes = any([G, C], [X]), st = any('checking', 'linking', 'refused'), H = { net: any('wait', 'ok', 'ok', 'ok', 'old', 'lost', 'signin', 'denied', 'nosignal'), at: now - any(1e3, 4e5), now, touched: now - any(1e3, 1e6), ready: rnd(4) > 0, why: any('', 'off'), links: L, list, own: !!rnd(2), newest: list.reduce((a, k) => Math.max(a, L[k].since), 0),
    tuned: any(0, 0, G, X), ends: rnd(2) ? now + any(-1e5, 6e5, 9e6) : 0, last: rnd(2) ? { code: any('time', 'user', 'loop', 'doubt', 'keyed', 'quiet'), nodes, at: now - any(1e4, 1e6), by: any('', 'KK7ION') } : null, note: null, busy: false, job: null, pend: null };
  if (H.net === 'wait') { H.links = {}; H.list = []; H.ready = false; } if (H.list.length) H.touched = Math.max(H.touched, H.at);
  if (!rnd(2)) { H.job = { state: st, code: st === 'refused' ? any('joined', 'unknown', 'tuned', 'cap', 'noanswer', 'loop', 'doubt', 'keyed', 'toobig', 'pause') : '', who: 'node 1', nodes, at: now - 3e3, mine: !!rnd(2), hours: 4, by: any('', 'KK7ION'), where: nodes.length > 1 ? 'pair' : 'hub' }; H.busy = st !== 'refused'; if (H.own && H.job.code === 'tuned') H.job.code = 'cap'; }
  if (!rnd(4)) H.pend = { kind: any('link', 'unlink', 'extend'), nodes, all: false, where: nodes.length > 1 ? 'pair' : 'hub', lost: !!rnd(2), slow: !!rnd(2) };
  v = rnd(6) ? { s: any('free', 'free', 'direct', 'twice', 'hubs', 'unknown'), why: any('ours', 'silent', ''), ours: !!rnd(2), hub: !rnd(5), g: [], c: [], more: false, at: now - any(1e3, 1e5) } : null;
  o = Z.top(v, H); if (!o) { assert.equal(v, null); continue; }
  assert.ok(o.head && !/undefined|NaN|\[object/.test(JSON.stringify(o)), JSON.stringify(o)); assert.ok(H.own ? !/[Yy]our node|Leaving AllStar/.test(JSON.stringify(o)) : !/link node/.test(JSON.stringify(o)), 'the right words for the node: ' + JSON.stringify(o)); const both = H.list.includes(G) && H.list.includes(C), code = o.code.startsWith('*3');
  if (o.btn === 'link' || code) { links += o.btn === 'link'; codes += code; const blind = !code && !!v && v.s === 'unknown' && v.why === 'silent' && H.own && H.net === 'ok' && H.ready; blinds += blind; assert.ok(v && (v.s === 'free' || blind) && !v.hub && !H.busy && (!both || (H.net !== 'ok' && now > H.ends + 3e5)), JSON.stringify([o, H])); assert.ok(!(H.pend && ['link', 'unlink'].includes(H.pend.kind) && H.pend.where === 'pair')); }
  if (H.net === 'ok' && H.last && ['loop', 'doubt', 'keyed'].includes(H.last.code) && now - H.last.at < 3e5) assert.ok(!code, 'a phone code right after a drop: ' + JSON.stringify([o, H]));
  if (v && v.hub) assert.ok(!/^Not linked$/.test(o.head) || (both && !H.links[G].up) || (both && !H.links[C].up), o.head); if (H.net === 'old') assert.ok(!code && o.cls !== 'ok' || !/node/.test(o.head)); if (o.btn === 'force' || o.btn === 'leave') assert.ok(H.net === 'ok' && H.job.mine && H.job.code === (o.btn === 'leave' ? 'tuned' : 'unknown') && (!v || v.s === 'free' || v.s === 'unknown')); if (o.listen) assert.ok(both && o.btn === 'unlink' && !H.list.includes(H.tuned));
  if (H.own && H.net !== 'ok') assert.ok(!code && o.head !== 'Not linked', 'the other one may have linked them: ' + JSON.stringify([o, H]));
  if (o.btn === 'link') assert.ok(H.net === 'ok' && H.ready); if (code) assert.ok(H.net === 'ok' ? H.list.length < 2 : now - H.touched >= 3e5 , JSON.stringify([o, H]));
  const stale = H.net !== 'ok' && ((H.ends && now > H.ends + 6e4) || (v && v.at > H.at + 3e5));      // no answer from the hub, and what it last said has run out
  if (both && o.code && !stale) assert.fail('a phone code while his own node links them: ' + JSON.stringify([o, H, v]));
}
assert.ok(links > 800 && codes > 800 && blinds > 100, links + ' ' + codes + ' ' + blinds); console.log('grizlink-hub: all passed (100000 random moments: ' + links + ' offered the Link button, ' + codes + ' a phone link code)');
