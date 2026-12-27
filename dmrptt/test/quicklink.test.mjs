// The words and rules of the one-click "Grizzly + Corbett" button of the PC app: dmr/desktop/quicklink.js. Run from the repo root:  node dmrptt/test/quicklink.test.mjs
// Offline: the hub is test/grizlink-fake.mjs and the clock is a fake one. Nothing is linked. The button on the page: quicklink-browser.test.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict';
import { FakeHub, G, C, HUB } from './grizlink-fake.mjs';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
for (const f of ['dmrptt/asldir.js', 'dmrptt/grizlink.js', 'dmr/desktop/quicklink.js']) (0, eval)(read(f));
const Z = globalThis.HoldenGriz, Q = globalThis.HoldenQuick, X = 551585, Y = 27583, NAME = { [G]: 'Grizzly 147.040', [C]: 'Corbett 145.410', [Y]: 'Hood River 145.150' }, name = n => NAME[n] || 'Node ' + n;
const real = setImmediate, settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => real(r)); };
async function start(f) {
  const w = { t: 1766692800000, timers: [], id: 0, online: true, noteAt: 0, me: {} }; w.srv = new FakeHub(() => w.t); w.srv.node = 697846; if (f) f(w.srv, w);
  const set = (g, ms) => { w.timers.push({ id: ++w.id, at: w.t + ms, g }); return w.id; }, clear = id => { w.timers = w.timers.filter(x => x.id !== id); };
  w.go = async ms => { const end = w.t + ms; await settle(); for (;;) { const n = w.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]; if (!n) break; w.t = Math.max(w.t, n.at); clear(n.id); n.g(); await settle(); } w.t = end; };
  const fetch = (u, o) => { const r = w.srv.handle(o.method, u.slice(HUB.length), o.headers, o.body); return r ? Promise.resolve({ status: r.code, json: async () => JSON.parse(JSON.stringify(r.body)) }) : Promise.reject(new TypeError('no')); };
  w.hub = Z.hub({ fetch, token: async () => 'tok-1', now: () => w.t, set, clear, online: () => w.online, visible: () => true, change: () => {}, rid: () => 'test-rid-' + (++w.id), tuned: () => 0, name });
  w.say = more => { const v = w.hub.view(); if (v.note !== w.note) { w.note = v.note; w.noteAt = v.now; } return Q.words(v, { pair: [G, C], name, limit: 95000, noteAt: w.noteAt, check: null, why: null, maybe: null, un: !!w.un, ...more }); };
  w.is = (line, act, more, what) => { const o = w.say(more); assert.deepEqual([(o.line + o.rest).replace(/\d\d:\d\d/, 'HH:MM'), o.act], [line, act], what); return o; };
  w.link = () => w.hub.link([G, C], 4, false, 'pair'); w.hub.open(); await settle(); return w;
}
let w, o;

/* not linked -> a click -> linked, with the time left -> a click -> not linked */
w = await start(); o = w.is('Not linked by your hub.', 'link'); assert.deepEqual([o.label, o.lamp, o.on], ['Link', 'off', false]);
o = w.is('Checking for a loop\u2026', 'stop', { check: [G, C] }); assert.ok(o.busy);
w.link(); o = w.is('Linking\u2026', 'stop'); assert.deepEqual(o.nodes, [G, C]); await settle(); w.is('Checking for a loop\u2026', 'stop'); await w.go(4000); w.is('Linking\u2026', 'stop'); await w.go(6000);
o = w.is('Linked, 4 h left', 'unlink'); assert.deepEqual([o.label, o.lamp, o.on, o.line], ['Unlink', 'ok', true, 'Linked'], 'the minutes are not in the words that are read out'); await w.go(60000); w.is('Linked, 3 h 59 min left', 'unlink');
w.hub.unlink([G, C], 'pair'); w.is('Unlinking\u2026', ''); await settle(); w.is('Not linked by your hub.', 'link');
/* the time limit */
w = await start(s => { s.put(G, C); s.ends = s.s() + 65; }); w.is('Linked, 2 min left', 'unlink'); await w.go(30000); w.is('Linked, less than 1 min left', 'unlink'); await w.go(60000); w.is('Time ran out at HH:MM.', 'link');
for (const [ms, t] of [[0, 'time is up'], [59999, 'less than 1 min left'], [60000, '1 min left'], [3600000, '1 h left'], [3660000, '1 h 1 min left'], [14400000, '4 h left']]) assert.equal(Q.left(ms), t);

/* made or ended somewhere else */
w = await start(s => { s.you = 'KK7ION'; s.put(G, C); s.you = 'KJ7DTS'; }); w.is('Linked by KK7ION, 4 h left', 'unlink'); w.srv.last = { code: 'user', nodes: [G, C], at: w.srv.s(), by: 'KK7ION' }; w.srv.links = []; w.srv.ends = null; await w.go(21000); w.is('KK7ION unlinked them at HH:MM.', 'link'); await w.go(12 * 3600000); w.is('Not linked by your hub.', 'link');
w = await start(s => { s.job = { rid: 'x', state: 'linking', code: '', nodes: [G, C], at: s.s(), hours: 4, by: 'KK7ION' }; s.linkS = 90; }); o = w.is('KK7ION is linking them\u2026', 'stop'); assert.deepEqual(o.nodes, [G, C]);
w = await start(s => { s.job = { rid: 'x', state: 'linking', code: '', nodes: [X], at: s.s(), hours: 4, by: 'KK7ION' }; s.linkS = 90; }); w.is('KK7ION is linking Node 551585\u2026', '', {}, 'his other link is not this button\u2019s to stop');
for (const [c, t] of [['loop', 'Audio loop'], ['doubt', 'Possible loop'], ['keyed', 'Both sides were on the air at once']]) { w = await start(s => { s.last = { code: c, nodes: [C], at: s.s() - 5, by: null }; }); assert.equal(w.is(t + ', unlinked at HH:MM. Try again in 2 min.', '').label, 'Wait'); await w.go(70000); w.is(t + ', unlinked at HH:MM. Try again in 1 min.', ''); await w.go(60000); w.is(t + ', unlinked at HH:MM.', 'link'); }
for (const [c, t] of [['quiet', 'Quiet for 30 minutes, unlinked at HH:MM.'], ['off', 'Your hub was switched off at HH:MM.'], ['restart', 'Your hub restarted at HH:MM.']]) { w = await start(s => { s.last = { code: c, nodes: [G, C], at: s.s() - 5, by: null }; }); w.is(t, 'link'); }
w = await start(s => { s.last = { code: 'loop', nodes: [X], at: s.s() - 5, by: null }; }); w.is('Not linked by your hub.', 'link', {}, 'the end of another link is not told here');

/* every refusal: a few words, never "undefined"; after the guard's own the hub waits 2 minutes, and so does the button */
for (const c of ['joined', 'unknown', 'badnode', 'blocked', 'full', 'cap', 'off', 'asterisk', 'unregistered', 'noanswer', 'loop', 'doubt', 'keyed', 'toobig', 'pause', 'zzz']) { w = await start(s => { s.refuse.all = c; }); w.link(); await w.go(12000); o = w.say(); const wait = ['loop', 'doubt', 'keyed', 'pause'].includes(c);
  assert.ok(o.line.includes('Not linked.') && o.line.length < 90 && !/undefined/.test(o.line), c + ': ' + o.line); assert.deepEqual([o.act, o.label, o.lamp, o.on], [wait ? '' : 'link', wait ? 'Wait' : 'Link', 'warn', false], c); await w.go(125000); assert.equal(w.say().act, 'link', c + ': again after 2 minutes'); assert.equal(w.srv.posts().length, 1, 'never tried again by itself'); }
w = await start(s => { s.ready = false; s.why = 'off'; }); w.is('Your hub is switched off.', 'link');

/* no answer = in doubt, and the safe direction is offered */
w = await start(s => { s.down = false; }); w.srv.lose = 'after'; w.link(); await settle(); w.srv.down = true; await w.go(1000); o = w.is('No answer. It may be linked.', 'unlink'); assert.deepEqual([o.nodes, o.label, o.on, o.lamp], [[G, C], 'Unlink', false, 'warn']); w.srv.down = false; await w.go(12000); w.is('Linked, 4 h left', 'unlink');
w = await start(); w.srv.lose = 'before'; w.link(); await settle(); await w.go(4000); w.is('Your hub didn\u2019t get that click. Not linked.', 'link'); assert.equal(w.srv.posts().length, 1);
w = await start(s => s.put(G, C)); w.srv.down = true; w.un = true; w.hub.unlink([G, C], 'pair'); await settle(); await w.go(1000); w.is('No answer. It may still be linked.', 'unlink'); w.srv.down = false; await w.go(15000); w.is('Unlinking failed. Still linked, 4 h left', 'unlink');
w = await start(s => { s.down = true; }); w.is('Can\u2019t reach your hub.', 'link'); w.is('Can\u2019t reach your hub. It may be linked.', 'unlink', { maybe: [G, C] });
w = await start(s => s.put(G, C)); w.srv.down = true; await w.go(60000); assert.equal(w.say().line, 'Linked', 'a minute old is still an answer'); await w.go(60000); o = w.is('Can\u2019t reach your hub. Linked at HH:MM.', 'unlink'); assert.equal(o.on, false, 'not green on an old answer');
w = await start((s, x) => { x.online = false; }); w.is('No internet.', 'link'); w = await start(s => { s.good.clear(); }); assert.match(w.say().line, /^Your sign-in has run out/); w = await start(s => { s.person = false; }); assert.equal(w.say().act, '');

/* a doubt stays until the hub answers, also when its last answer is a second old and the Unlink was turned down */
w = await start(); w.srv.lose = 'after'; w.link(); await settle(); w.srv.down = true; await w.go(1000); w.srv.handle = m => m === 'POST' ? { code: 401, body: {} } : null; w.un = true; w.hub.unlink([G, C], 'pair'); await settle(); await w.go(1000);
o = w.is('Your sign-in was old. Click again. It may be linked.', 'unlink', { maybe: [G, C] }); assert.equal(o.on, false); await w.go(300000); w.is('Can\u2019t reach your hub. It may be linked.', 'unlink', { maybe: [G, C] });
/* the hub goes silent during a link: never "still reaching", however long it lasts */
for (const [by, limit] of [[null, 95000], ['KK7ION', 335000]]) { w = await start(s => { s.job = { rid: 'x', state: 'linking', code: '', nodes: [G, C], at: s.s(), hours: 4, by }; s.linkS = 1; }); w.srv.down = true; for (let t = 1; t <= 340; t++) { await w.go(1000); if (t < 10) continue; o = w.say({ limit, maybe: [G, C] }); assert.ok(/It may be linked\.$/.test(o.line) && o.act === 'unlink' && !o.on, t + ' s: ' + o.line); } }
/* an Unlink or Stop that did nothing says so, and what is on stays shown */
for (const [code, t] of [[401, 'Your sign-in was old. Click again'], [409, 'Your hub is busy with another link'], [400, 'Your hub didn\u2019t accept that']]) { w = await start(s => s.put(G, C)); const h = w.srv.handle.bind(w.srv); w.srv.handle = (m, ...a) => m === 'POST' ? { code, body: {} } : h(m, ...a); w.un = true; w.hub.unlink([G, C], 'pair'); await settle(); await w.go(4000); o = w.is(t + '. Still linked, 4 h left', 'unlink'); assert.deepEqual([o.on, o.lamp], [true, 'warn']); await w.go(121000); assert.equal(w.say().lamp, 'ok', 'not for ever'); }
w = await start(s => { s.linkS = 60; }); w.link(); await w.go(4000); w.srv.good.clear(); w.un = true; w.hub.unlink([G, C], 'pair'); await settle(); w.is('Your sign-in was old. Click again. Linking\u2026', 'stop');

/* another pair: named, and never this button's to stop */
const Q2 = 'Hood River 145.150 and Node 551585'; w = await start(s => { s.linkS = 60; }); assert.equal(w.is('Your hub is linking ' + Q2 + '\u2026', '', { check: [Y, X] }).busy, true); w.hub.link([Y, X], 4, false, 'hub'); w.is('Your hub is linking ' + Q2 + '\u2026', ''); await w.go(5000); w.is('Your hub is linking ' + Q2 + '\u2026', '');
w.srv.down = true; await w.go(5000); w.is('No answer. ' + Q2 + ' may be linked.', '', { maybe: [Y, X] }); await w.go(200000); w.is('Can\u2019t reach your hub. ' + Q2 + ' may be linked.', '', { maybe: [Y, X] });
/* the pair is linked and a third node is being added: it stays "Linked", and can be unlinked */
w = await start(s => { s.put(G, C); s.linkS = 60; s.job = { rid: 'x', state: 'checking', code: '', nodes: [Y], at: s.s(), hours: 4, by: 'KK7ION' }; }); for (let i = 0; i < 3; i++) { o = w.is('Linked. Hood River 145.150 is being added. 4 h left', 'unlink'); assert.deepEqual([o.on, o.lamp, o.nodes], [true, 'ok', [G, C]]); await w.go(4000); } w.is('Linked. Hood River 145.150 is being added. 4 h left', 'unlink', { check: [Y, X] });

/* other nodes on the hub */
w = await start(s => s.put(G, C, Y)); o = w.is('Linked. Hood River 145.150 is on too, and stays if you unlink. 4 h left', 'unlink'); assert.deepEqual(o.nodes, [G, C], 'only these two');
w = await start(s => s.put(G, C, X, Y)); assert.match(w.say().line, /Node 551585 and Hood River 145\.150 are on too, and stay if you unlink$/);
for (const a of [[Y], [G, Y]]) { w = await start(s => s.put(...a)); o = w.is('Hood River 145.150 is on your hub. A link would join it too.', 'card'); assert.equal(o.label, 'Open\u2026'); }
w = await start(s => s.put(G)); w.is('Only Grizzly 147.040 is on your hub.', 'link');

/* the words in the message box */
for (const t of ['.link', '/link', ' .LINK ', '/Link']) assert.deepEqual(Q.parse(t), { k: 'link', a: null, bad: false }, t); assert.equal(Q.parse('/unlink').k, 'unlink'); assert.equal(Q.parse('.links').k, 'links');
for (const t of ['link', 'links', '.linked', '.linkx', '. link', '..link', '/linkup', 'see .link', '.unlinked', '', null, '.lin', '@link']) assert.equal(Q.parse(t), null, String(t));
for (const t of ['.link grizzly corbett', '.link grizzly + corbett', '/link Grizzly and Corbett', '.link grizzly, corbett']) { const p = Q.parse(t); assert.equal(p.bad, false, t); assert.deepEqual(p.a.map(x => x.toLowerCase()), ['grizzly', 'corbett']); } assert.deepEqual(Q.parse('.link hood river + corbett').a, ['hood river', 'corbett']);
for (const t of ['.link 551583', '.link a b c', '.links 1 2', '.unlink all', '.link a + ']) assert.equal(Q.parse(t).bad, true, t);
const list = read('dmrptt/asldir.txt').split('\n').filter(x => /^\d+\|/.test(x)).map(x => { const p = x.split('|'); return { node: +p[0], call: p[1], desc: p[2] || '', city: p[3] || '' }; }), f = x => Q.find(list, x, [G, C], Z.canLink);
assert.deepEqual([f('Grizzly'), f('griz'), f('CORBETT'), f(String(G)), f(String(Y)), f('hood river')], [G, G, C, G, Y, list.filter(r => /^hood river,/i.test(r.city)).length === 1 ? Y : 0]); assert.deepEqual([f('99'), f('697840'), f('2999999'), f('n7lf'), f('nowhere'), f('<b>')], [0, 0, 0, 0, 0, 0], 'not in the list, ours, or more than one');
console.log('quicklink: all passed');
