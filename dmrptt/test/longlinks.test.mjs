// Links until somebody unlinks (12-26): what the card (dmrptt/grizlink.js) and the one-click button (dmr/desktop/quicklink.js) say and send with the new hub,
// and that both still work with an older one. Run from the repo root:  node dmrptt/test/longlinks.test.mjs
// Offline: the hub is test/grizlink-fake.mjs with a fake clock, and longlinks-status.json = answers of the real asl_hub.py, written by its make_status_samples.py. Nothing is linked.
// OLD=<folder with grizlink.js and quicklink.js of before> runs only the last part, with those: the pages that are open or cached when the hub is changed.
import fs from 'node:fs'; import assert from 'node:assert/strict';
import { FakeHub, G, C, HUB } from './grizlink-fake.mjs';
const OLD = process.env.OLD || '', read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
for (const f of ['dmrptt/asldir.js', OLD ? OLD + '/grizlink.js' : 'dmrptt/grizlink.js', OLD ? OLD + '/quicklink.js' : 'dmr/desktop/quicklink.js']) (0, eval)(read(f));
const Z = globalThis.HoldenGriz, Q = globalThis.HoldenQuick, X = 551585, NAME = { [G]: 'Grizzly', [C]: 'Corbett' }, name = n => NAME[n] || 'Node ' + n, REAL = JSON.parse(read('dmrptt/test/longlinks-status.json'));
const real = setImmediate, settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => real(r)); };
async function start(f) {
  const w = { t: 1798000000000, timers: [], id: 0, noteAt: 0 }; w.srv = new FakeHub(() => w.t); w.srv.node = 697846; w.srv.keep = true; if (f) f(w.srv, w);
  const set = (g, ms) => { w.timers.push({ id: ++w.id, at: w.t + ms, g }); return w.id; }, clear = id => { w.timers = w.timers.filter(x => x.id !== id); };
  w.go = async ms => { const end = w.t + ms; await settle(); for (;;) { const n = w.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]; if (!n) break; w.t = Math.max(w.t, n.at); clear(n.id); n.g(); await settle(); } w.t = end; };
  const fetch = (u, o) => { const r = w.srv.handle(o.method, u.slice(HUB.length), o.headers, o.body); return r ? Promise.resolve({ status: r.code, json: async () => JSON.parse(JSON.stringify(r.body)) }) : Promise.reject(new TypeError('no')); };
  w.hub = Z.hub({ fetch, token: async () => 'tok-1', now: () => w.t, set, clear, online: () => true, visible: () => true, change: () => {}, rid: () => 'test-rid-' + (++w.id), tuned: () => 0, name });
  w.top = v => Z.top(v === undefined ? { s: 'unknown', why: 'ours', ours: true, hub: true, g: [], c: [], more: false, at: w.t } : v, w.hub.view());
  w.words = more => Q.words(w.hub.view(), { pair: [G, C], name, limit: 95000, noteAt: w.noteAt, check: null, why: null, maybe: null, un: false, ...more });
  w.is = (line, act, more) => { const o = w.words(more); assert.deepEqual([(o.line + o.rest).replace(/\d\d:\d\d/g, 'HH:MM'), o.act], [line, act]); return o; };
  w.hub.open(); await settle(); return w;
}
/* one answer of the real hub, seen by the app at that very moment */
const seen = async k => { const w = await start((s, x) => { x.t = REAL[k].now * 1000 + 400; s.status = () => JSON.parse(JSON.stringify(REAL[k])); }); assert.equal(w.hub.view().net, 'ok', k + ' is an answer the app understands'); return w; };
const said = o => JSON.stringify(o); let w, o, v;

if (!OLD) {
  /* the choice: 0 hours goes to the new hub, is kept as "no end", and is said so. Never "time is up" */
  w = await start(); assert.equal(w.hub.view().keeps, true); assert.equal(w.hub.view().open, false, 'nothing linked = nothing open');
  assert.ok(w.hub.link([G, C], 0, false, 'pair')); await settle(); assert.equal(JSON.parse(w.srv.posts()[0].text).hours, 0); await w.go(12000); v = w.hub.view(); assert.deepEqual([v.open, v.ends, v.note], [true, 0, null]);
  o = w.is('Linked, until you unlink', 'unlink'); assert.deepEqual([o.lamp, o.on, o.busy], ['ok', true, false]); o = w.top(); assert.deepEqual([o.head, o.btn, o.open, o.end], ['Linked by your link node', 'unlink', true, 0]);
  await w.go(40 * 3600000); w.is('Linked, until you unlink', 'unlink'); assert.equal(w.srv.posts().length, 1);
  /* change the time, and back. An answer that got lost is judged by what the next status says */
  w.hub.extend(4); await settle(); w.is('Linked, 4 h left', 'unlink'); assert.equal(w.hub.view().open, false); w.srv.lose = 'after'; w.hub.extend(0); await w.go(3100); assert.deepEqual([w.hub.view().note, w.hub.view().open], [null, true]);
  w.hub.extend(1); await settle(); w.srv.lose = 'before'; w.hub.extend(0); await w.go(3100); assert.equal(w.hub.view().note.k, 'extfail');
  /* the hub is silent: it may still be linked, so Unlink stays, also a day later */
  w = await start(s => s.put(G, C)); w.srv.down = true; await w.go(26 * 3600000); o = w.is('Can\u2019t reach your hub. Linked at HH:MM.', 'unlink'); assert.equal(o.on, false); o = w.top(null); assert.ok(/^Linked by your link node at /.test(o.head) && !o.code, said(o));
  /* the far side let go: coming back, with the next try, then trying, then linked. Unlink all the time, never green, never a phone code */
  w = await start(s => s.put(G, C)); w.srv.drop(C); await w.go(21000); o = w.is('Corbett is coming back. Next try HH:MM.', 'unlink'); assert.deepEqual([o.on, o.lamp, o.back, o.label], [true, 'wait', true, 'Unlink']);
  o = w.top(); assert.equal(o.head, 'Coming back'); assert.match(o.say[0], /^Corbett dropped off\. Your hub links it again by itself, next try at \d+:\d\d( [AP]M)?\.$/); assert.deepEqual([o.btn, o.code, o.cls], ['unlink', '', 'warn']);
  await w.go(105000); w.is('Corbett is coming back\u2026', 'unlink'); assert.equal(w.top().say[0], 'Corbett dropped off. Your hub is linking it again now.'); assert.equal(w.hub.view().busy, false, 'it is not a request of anybody');
  await w.go(30000); w.is('Linked, until you unlink', 'unlink'); assert.equal(w.srv.posts().length, 0, 'the app sent nothing for it');
  w.srv.drop(C); w.srv.drop(G); await w.go(21000); w.is('Grizzly and Corbett are coming back. Next try HH:MM.', 'unlink'); assert.match(w.top().say[0], /^Grizzly and Corbett dropped off\. Your hub links them again/);
  w.srv.down = true; await w.go(120000); w.is('Can\u2019t reach your hub. Grizzly and Corbett had dropped off.', 'unlink'); o = w.top(null); assert.deepEqual([o.head, o.btn, o.code], ['Can\u2019t tell if they are linked', '', '']); w.srv.down = false; await w.go(21000);
  w.srv.links.forEach(l => { l.state = 'up'; delete l.back; delete l.now; }); w.srv.drop(C); await w.go(21000); w.hub.unlink([G, C], 'pair'); await settle(); assert.deepEqual(w.srv.links, []); w.is('Not linked by your hub.', 'link');
  /* a light and the line over the talk button: one that is still to come back carries no voice */
  const held = async k => { const w2 = { t: REAL[k].now * 1000 }, h = Z.holds({ fetch: async () => ({ status: 200, json: async () => REAL[k] }), token: async () => 'tok-1', now: () => w2.t, set: () => 1, clear: () => {}, online: () => true, visible: () => true, change: () => {}, rid: () => 'x', tuned: () => 0, name }); await h.ask(C); return h; };
  let h = await held('open'); assert.deepEqual([h.list(), h.known(C).nodes], [[G, C], [G]]); h = await held('back'); assert.deepEqual([h.list(), h.known(C), h.known(G)], [[G], null, null]);

  /* with the answers of the real hub */
  for (const [k, line, act, head] of [['nothing', 'Not linked by your hub.', 'link'], ['open', 'Linked, until you unlink', 'unlink', 'Linked by your link node'], ['back', 'Corbett is coming back. Next try HH:MM.', 'unlink', 'Coming back'], ['trying', 'Corbett is coming back\u2026', 'unlink', 'Coming back'],
    ['gone', 'Couldn\u2019t keep it linked, gave up at HH:MM.', 'link'], ['twelve', 'Linked, 11 h left', 'unlink', 'Linked by your link node'], ['bothback', 'Grizzly and Corbett are coming back. Next try HH:MM.', 'unlink', 'Coming back'], ['alone', 'KK7ION unlinked them at HH:MM.', 'link'],
    ['dropping', 'KK7ION unlinked them at HH:MM.', 'link'], ['unlinked', 'KK7ION unlinked them at HH:MM.', 'link'], ['restarted', 'Grizzly and Corbett are coming back. Next try HH:MM.', 'unlink', 'Coming back'], ['four', 'Linked, 3 h left', 'unlink', 'Linked by your link node'], ['checking', 'Checking for a loop\u2026', 'stop']]) {
    w = await seen(k); o = w.words(); console.log((k + '          ').slice(0, 11), JSON.stringify(o.line + o.rest), '|', w.top() && w.top().head);
    assert.deepEqual([(o.line + o.rest).replace(/\d\d:\d\d/g, 'HH:MM').replace(/ \d+ min left/, ' left'), o.act], [line, act], k); if (head) assert.equal(w.top().head, head, k); assert.ok(!/undefined|NaN|Infinity/.test(said([o, w.top()])));
  }
  w = await seen('alone'); assert.deepEqual([w.hub.view().alone, w.hub.view().open], [true, true]); w = await seen('dropping'); assert.equal(w.hub.view().open, false, 'on its way off');
  /* the end line: never "Linked until..." while one of them is not linked, in the card and in the hub's box. Another one that is coming back is no matter for the two */
  for (const [k, pair, box] of [['open', 'Linked until you unlink.', 'Linked until you unlink.'], ['back', null, 'Ends when you unlink.'], ['trying', null, 'Ends when you unlink.'], ['bothback', undefined, undefined], ['alone', undefined, 'Ends after 30 quiet minutes.'], ['nothing', null, null]]) {
    v = (await seen(k)).hub.view(); const a = Z.until(v, [G, C]), b = Z.until(v); if (pair !== undefined) assert.equal(a && a.t, pair, k); if (box !== undefined) assert.equal(b && b.t, box, k); if (k === 'bothback') assert.ok(/^Ends at/.test(b.t) && !/inked/.test(a.t + b.t)); }
  v = (await seen('open')).hub.view(); v.links[X] = { up: false, back: true, next: 0, since: v.now }; v.list = v.list.concat(X); assert.deepEqual([Z.until(v, [G, C]).t, Z.until(v).t], ['Linked until you unlink.', 'Ends when you unlink.']);
  for (const x of [{ back: 'x' }, { back: -1 }, { back: null }, { back: NaN }, { state: 'up', back: 5 }]) { const s = JSON.parse(said(REAL.back)); Object.assign(s.links[1], x); assert.deepEqual([Z.clean(s).links[1].back, Z.clean(s).links[1].next], [false, 0], said(x)); }
  for (const x of [undefined, null, 5, 'x', [], [1, 4, 12], ['0']]) assert.equal(Z.clean({ ...REAL.open, hours: x }).keeps, false);

  /* an older hub: no 0 in `hours`. Never asked for it, and nothing says "until you unlink" */
  w = await start(s => { s.keep = false; s.put(G, C); }); assert.deepEqual([w.hub.view().keeps, w.hub.view().open], [false, false]); w.is('Linked, 4 h left', 'unlink'); w.srv.ends = null; w.srv.step = () => {}; await w.go(21000); assert.ok(!/until you/.test(said([w.words(), w.top()])));

  /* .link 4h */
  for (const [t, a, h1, bad] of [['.link', null, undefined, false], ['.link 4h', null, 4, false], ['.link 12 h', null, 12, false], ['.link 1 hour', null, 1, false], ['/link 4 HOURS', null, 4, false], ['.link 27583 551585 12h', ['27583', '551585'], 12, false], ['.link hood river + corbett 1h', ['hood river', 'corbett'], 1, false], ['.link 27583 4h', ['27583'], 4, true],
    ['.link 3h', null, 3, true], ['.link 0h', null, 0, true], ['.link 4', ['4'], undefined, true], ['.unlink 4h', ['4h'], undefined, true], ['.links 4h', ['4h'], undefined, true]]) { const p = Q.parse(t); assert.deepEqual([p.a, p.h, p.bad], [a, h1, bad], t); }

  /* nothing in any mix of it has a hole in it, and no way to link or a phone code while the hub has both, or brings one back */
  let seed = 7; const rnd = k => { let x = seed = seed + 0x6d2b79f5 | 0; x = Math.imul(x ^ x >>> 15, x | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61); return ((x ^ x >>> 14) >>> 0) % k; }, any = (...a) => a[rnd(a.length)], heads = {};
  for (let i = 0; i < 40000; i++) {
    const now = 1e12, L = {}, list = [G, C, X].filter(() => rnd(3)), keeps = !!rnd(5); for (const n of list) { const back = keeps && !rnd(3); L[n] = { up: !back && rnd(5) > 0, back, next: back ? any(0, now - 5e3, now + 9e4) : 0, going: !rnd(9), since: now - any(1e4, 1e6), by: any('', 'KK7ION') }; }
    const ends = rnd(2) ? now + any(-1e5, 6e5, 9e6) : 0, H = { net: any('ok', 'ok', 'ok', 'old', 'lost', 'nosignal', 'signin'), at: now - any(1e3, 4e5), now, touched: now - any(1e3, 1e6), ready: !!rnd(5), why: any('', 'off', 'starting'), links: L, list, own: true, keeps, alone: !rnd(4), ends, open: keeps && !ends && list.some(n => !L[n].going), newest: list.reduce((a, n) => Math.max(a, L[n].since), 0),
      tuned: any(0, G), last: rnd(2) ? { code: any('gone', 'user', 'loop', 'quiet', 'restart', 'time'), nodes: any([G, C], [C], [G]), at: now - any(1e4, 1e6), by: any('', 'KK7ION') } : null, note: null, busy: false, job: null, pend: null };
    const o1 = Z.top(any(null, { s: any('free', 'direct', 'hubs', 'unknown'), why: any('ours', 'silent'), ours: false, hub: !rnd(4), g: [], c: [], more: false, at: now - any(1e3, 1e5) }), H), o2 = Q.words(H, { pair: [G, C], name, limit: 95000, check: null, why: null, maybe: null, un: false, noteAt: 0 });
    const both = L[G] && L[C], bad = said([o1, o2, H]); assert.ok(!/undefined|NaN|Infinity|Invalid/.test(said([o1, o2])), bad); if (o1) heads[o1.head] = 1; const u = Z.until(H, [G, C]); if (list.some(n => L[n].back)) assert.ok(!/inked/.test((Z.until(H) || {}).t), bad); if (both && u && (L[G].back || L[C].back)) assert.ok(!/inked/.test(u.t), bad);
    if (both && H.net === 'ok') { assert.ok((!H.open || o2.act !== 'link') && (!o1 || (o1.btn !== 'link' && !o1.code)), bad); if ((L[G].back || L[C].back) && o1) assert.ok(o1.cls !== 'ok' && o1.head !== 'Linked by your link node', bad); }
    if (o2.lamp === 'ok') assert.ok(both && L[G].up && L[C].up, bad); if (!keeps) assert.ok(!/until you unlink|oming back/.test(said([o1, o2])), bad);
  }
  assert.ok(heads['Coming back'] && heads['Linked by your link node']); console.log('longlinks: all passed');
} else {
  /* a page from before with the new hub: it reads every answer, says nothing false that matters, and Unlink is always there while the hub has both */
  for (const k of Object.keys(REAL)) { w = await seen(k); v = w.hub.view(); const both = v.list.includes(G) && v.list.includes(C); o = Q ? w.words() : null; const t = w.top(); console.log((k + '          ').slice(0, 11), o ? JSON.stringify(o.line + o.rest) + ' [' + o.label + ']' : '(no quicklink)', '|', t && t.head, '| button:', t && t.btn);
    assert.ok(!/undefined|NaN|Infinity/.test(said([o, t])), said([o, t])); if (both) { assert.equal(t.btn, 'unlink'); assert.equal(t.code, ''); if (o) assert.equal(o.act, 'unlink'); if (['back', 'trying', 'bothback', 'restarted'].includes(k)) assert.ok(t.cls !== 'ok' && (!o || o.lamp !== 'ok'), 'not shown as linked'); } }
  w = await start(); for (const h of [1, 4, 12]) { w.hub.link([G, C], h, false, 'pair'); await w.go(12000); assert.equal(w.top().head, 'Linked by your link node'); w.hub.unlink(null, 'hub'); await w.go(4000); }
  console.log('longlinks, a page from before: all passed');
}
