// Tests for Grizzly and Corbett: dmrptt/grizlink.js. Run from the repo root:  node dmrptt/test/grizlink.test.mjs
// Offline: the AllStarLink API is a stub. Nothing is called, tuned, linked or transmitted.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const SRC = read('dmrptt/grizlink.js'), WEB = read('dmrptt/index.html');
(0, eval)(read('dmrptt/asldir.js')); (0, eval)(SRC);
const Z = globalThis.HoldenGriz, A = globalThis.HoldenASL;
const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/ .*/g, '');
assert.ok(!/innerHTML|localStorage|sessionStorage|WebSocket|XMLHttpRequest|sendBeacon|chanGo|doTune|txOn|cmd:|location\.(href|assign|replace)|window\.open|\.click\(\)/.test(code), 'keeps nothing, tunes nothing, starts no call by itself');
assert.equal(code.split('fetch(').length - 1, 2, 'one place asks the hub, one hands it the browser\u2019s fetch'); assert.deepEqual([...new Set(code.match(/https?:\/\/[^'\s]+/g))], ['https://kj7dts-server.tail34c6a5.ts.net/aslhub'], 'one address of its own');
assert.equal(code.split('tok }').length - 1, 1, 'the token goes in one place'); assert.ok(code.includes("headers: { Authorization: 'Bearer ' + tok }") && !/console\./.test(code));
assert.equal(code.split('tel:').length - 1, 1); assert.ok(/LINE = '\+17632300000'/.test(code), 'the phone link is the bare public number: no *, #, comma or PIN');
assert.ok(!/type = 'password'|'textarea'|prompt\(/.test(code) && code.split("'input'").length - 1 === 2, 'the only boxes are the time choice and the node search: nowhere to type a PIN'); assert.ok(code.includes("var PHONE = '';"), 'the Holden Phone button stays off until VOIP has built its half');
assert.ok(!/\*71|\*76|\*73/.test(code), 'no disconnect-all');
assert.ok(WEB.indexOf('asldir.js?v=') < WEB.indexOf('grizlink.js?v=') && WEB.includes('HoldenGriz.button(box,myCall,function(f){ return user.getIdToken(!!f); })') && WEB.includes('if(window.HoldenGriz)HoldenGriz.close();'));
assert.ok(Z.allowed('KJ7DTS') && Z.allowed('kj7dts')); assert.ok(Z.allowed('KK7ION') && Z.allowed('kk7ion')); for (const c of ['KK7RBQ', '', null, undefined, 'KJ7DTSX']) assert.ok(!Z.allowed(c));

/* a small world: node -> 'T551584,R123' the way the API writes it. null = publishes nothing, 'x' = no answer */
const G = 551583, C = 27584, K = 551584, J = 2554, FREQ = { 551583: ['147.040/440.550 (+)', 'Prineville, OR'], 27584: ['145.410', 'Corbett, Oregon'], 551585: ['440.025', 'Happy Valley, OR'], 551586: ['147.020', 'Medford, OR'], 27583: ['145.150', 'Hood River, Oregon'], 27587: ['145.190', 'The Dalles, Oregon'] };
let asked = [];
const run = async (world, hub) => {
  A._reset(); asked = [];
  globalThis.fetch = async u => { const n = u.split('/').pop(); asked.push(+n); const w = world[n]; if (w === 'x') throw new Error('down');
    return { ok: true, json: async () => w === null || w === undefined ? { stats: null } : { stats: { data: { time: String(Date.now() / 1000), nodes: w, linkedNodes: w.split(',').map(x => x.slice(1)).filter(x => FREQ[x]).map(x => ({ name: x, node_frequency: FREQ[x][0], server: { Location: FREQ[x][1] } })) } } } }; };
  const v = await Z.check(n => Z.look(A, n, hub)); return { ...v, w: Z.words(v) };
};
const K5 = { 551585: 'T551584', 551586: 'T551584', 551587: 'T551584', 551588: 'T551584' }, J3 = { 27583: 'T2554', 27587: 'T2554', 27953: 'T2554' };
const link = v => v.w.act === 'link', safe = v => assert.ok(!link(v) && !v.w.code.startsWith('*3'), 'no link code');
let v;

/* the real picture at 11:45 AM on 12-25: apart, with our own app node on Corbett */
const APART = { [G]: 'T551584', [K]: 'T551583,T551585,T551586,T551587,T551588', ...K5, [C]: 'T2554,T697840', [J]: 'T27584,T27583,T27587,T27953', ...J3 };
v = await run(APART); assert.equal(v.s, 'free'); assert.equal(v.w.code, '*327584'); assert.ok(v.ours && v.w.say.join(' ').includes('own AllStar nodes')); assert.ok(asked.length <= 10, 'inside the budget: ' + asked.length);
assert.deepEqual(v.w.say.slice(0, 1), ['This can\u2019t tell if a net is on. Listen first.'], 'hd2.29 (Christian): no list of what gets joined'); assert.ok(!v.w.say.join(' ').includes('joins'));
/* the real picture at 10:24 AM: joined through the two hubs. The answer I got wrong by hand that morning. */
v = await run({ ...APART, [K]: APART[K] + ',T2554', [J]: APART[J] + ',T551584,T543260', 543260: 'T2554' }); assert.equal(v.s, 'hubs'); assert.equal(v.w.code, ''); safe(v); assert.ok(asked.length <= 4);
/* the night before: a direct link, seen from either end */
v = await run({ ...APART, [G]: 'T27584' }); assert.equal(v.s, 'direct'); assert.equal(v.w.code, '*127584'); safe(v);
v = await run({ ...APART, [G]: null, [C]: 'T2554,T551583' }); assert.equal(v.s, 'direct');
v = await run({ ...APART, [G]: 'T2554', [J]: APART[J] + ',T551583' }); assert.equal(v.s, 'hubs', 'Grizzly straight on Joel\u2019s hub');
v = await run({ ...APART, 551585: 'T551584,T777777', 777777: 'T551585,T27583', 27583: 'T2554,T777777' }); assert.notEqual(v.s, 'free', 'a path through the leaves'); safe(v);
v = await run({ ...APART, [G]: '' }); assert.equal(v.s, 'free', 'Grizzly on its own');

/* anything short of proof: no link code */
const OURS = { ...APART }; // Corbett's side can never prove it while our own node is there, so Grizzly's side must be whole
v = await run({ ...OURS, [K]: null }); assert.equal(v.s, 'unknown'); safe(v); assert.equal(v.w.code, '*127584');
v = await run({ ...OURS, 551587: null }); assert.equal(v.s, 'unknown'); safe(v);
v = await run({ ...OURS, 551586: 'x' }); assert.equal(v.s, 'unknown'); safe(v);
v = await run({ ...OURS, [G]: 'x', [C]: 'x' }); assert.equal(v.s, 'unknown'); safe(v);
v = await run({ ...OURS, [G]: null }); assert.equal(v.s, 'unknown'); safe(v);
v = await run({ ...OURS, [G]: 'T551584,R27584' }); assert.equal(v.why, 'ears'); safe(v);
v = await run({ ...OURS, [G]: 'T551584,C27584' }); assert.equal(v.why, 'ears', 'still connecting'); safe(v);
v = await run({ ...OURS, [K]: APART[K] + ',R2554' }); assert.equal(v.s, 'unknown', 'one-way between the hubs'); safe(v);
v = await run({ ...OURS, [C]: APART[C] + ',R551586' }); assert.equal(v.s, 'unknown', 'one-way from Corbett into Grizzly\u2019s side'); safe(v);
v = await run({ ...OURS, 551588: 'T551584,T1998' }); assert.equal(v.why, 'private'); safe(v);
v = await run({ ...OURS, [G]: 'T551584,T697840' }); assert.equal(v.s, 'unknown', 'our own node on both sides may be the path'); safe(v);
v = await run({ ...OURS, [K]: APART[K] + ',' + Array.from({ length: 30 }, (_, i) => 'T' + (610000 + i)).join(','), ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [610000 + i, 'T551584'])) }); assert.equal(v.s, 'unknown'); safe(v); assert.ok(asked.length <= 10, 'never more than 10 looks: ' + asked.length);
/* proof from Corbett's side when Grizzly's side can't give it and our node is gone */
v = await run({ ...APART, [K]: null, [C]: 'T2554' }); assert.equal(v.s, 'free'); assert.ok(v.more);
/* the link hub on a node of its own (697846): the app's node, the CORBETT talkgroup's and Preston's are dead ends, on any side, on both, in any mode. The hub's own node still counts */
const OWN = 697846, LEAF = ['T697840', 'R697840', 'C697840', 'T697843', 'R697843', 'T697841', 'T697840,T697843,T697841'];
for (const x of LEAF) for (const y of ['', ...LEAF]) { v = await run({ ...APART, [G]: 'T551584,' + x, [C]: 'T2554' + (y && ',' + y) }, OWN); assert.equal(v.s, 'free', x + ' | ' + y); assert.ok(!v.hub && !v.ours && link(v)); assert.ok(!asked.some(n => n >= 697840 && n <= 697849), 'our own nodes are never looked up'); }
v = await run({ ...APART, [G]: 'T551584,T697840' }); assert.equal(v.s, 'unknown', 'tonight\u2019s hub is on the app\u2019s node: there it may be the path'); assert.ok(v.hub); v = await run({ ...APART, [G]: 'T551584,T697840' }, 697840); assert.ok(v.hub && v.s === 'unknown');
v = await run({ ...APART, [G]: 'T551584,T697846', [C]: 'T2554,T697846,T697840' }, OWN); assert.ok(v.hub && v.s === 'unknown'); safe(v);
v = await run({ ...APART, [K]: null, [C]: 'T2554,T697846' }, OWN); assert.equal(v.s, 'unknown'); safe(v); v = await run({ ...APART, [K]: null, [C]: 'T2554,T697840' }, OWN); assert.equal(v.s, 'free', 'proof from Corbett\u2019s side, with the app on it');
v = await run({ ...APART, [K]: APART[K] + ',T2554,T697840', [J]: APART[J] + ',T551584' }, OWN); assert.equal(v.s, 'hubs');
/* 12-26: a node that misses one answer is asked once more; one that stays silent is still no proof, and never more than two extra questions */
const twice = async (world, miss) => { A._reset(); asked = []; const n0 = {}; const real = globalThis.fetch;
  globalThis.fetch = async u => { const n = +u.split('/').pop(), k = n0[n] = (n0[n] || 0) + 1, m = miss[n]; asked.push(n); if (m && k <= m[0]) { if (m[1] === 'x') throw new Error('down'); return { ok: true, json: async () => ({ stats: null }) }; }
    return { ok: true, json: async () => ({ stats: { data: { time: String(Date.now() / 1000), nodes: world[n] || '', linkedNodes: [] } } }) }; };
  try { const v = await Z.check(Z.patient(A, OWN, () => true, 1)); return { ...v, w: Z.words(v) }; } finally { globalThis.fetch = real; } };
for (const how of ['x', null]) for (const n of [G, K, 551587, 551588]) { v = await twice(APART, { [n]: [1, how] }); assert.equal(v.s, 'free', n + ' missed once ' + how); assert.ok(link(v) && asked.length <= 12, 'budget ' + asked.length); }
for (const how of ['x', null]) { v = await twice(APART, { 551587: [9, how] }); assert.equal(v.s, 'unknown'); assert.equal(v.why, 'silent'); safe(v); assert.equal(asked.filter(n => n === 551587).length, 2); }
v = await twice(APART, { [K]: [9, 'x'], [J]: [9, 'x'], 551587: [9, 'x'] }); assert.equal(v.s, 'unknown'); safe(v); assert.ok(asked.length <= 12);
v = await twice({ ...APART, [K]: APART[K] + ',T2554' }, { [K]: [1, 'x'] }); assert.equal(v.s, 'hubs', 'the second answer shows the hubs joined'); safe(v);
/* a report that is too old is no report */
A._reset(); globalThis.fetch = async () => ({ ok: true, json: async () => ({ stats: { data: { time: String(Date.now() / 1000 - 3600), nodes: '', linkedNodes: [] } } }) });
v = await Z.check(n => Z.look(A, n)); assert.equal(v.s, 'unknown');

/* Joel's mobile repeater sits on the K7RPT hub but only listens, on every link: nothing passes through it (12:13 PM on 12-25) */
v = await run({ ...OURS, [K]: APART[K] + ',T27591', 27591: 'R551584,R55915,R54189' }); assert.equal(v.s, 'free'); assert.equal(asked.includes(55915), false);
v = await run({ ...OURS, [K]: APART[K] + ',T27591', 27591: 'R551584,C55915' }); assert.equal(v.s, 'unknown', 'still connecting is not listening'); safe(v);
v = await run({ ...OURS, [K]: APART[K] + ',T27591', 27591: 'T551584,R55915' }); assert.equal(v.s, 'unknown', 'it passes on what it hears'); safe(v);
v = await run({ ...OURS, [G]: 'T551584,TKJ7DTS-P' }); assert.equal(v.s, 'free', 'his own phone call is not a path');
/* linked twice: our direct link while the hubs are joined too */
v = await run({ ...APART, [G]: 'T551584,T27584', [C]: 'T2554,T551583', [K]: APART[K] + ',T2554', [J]: APART[J] + ',T551584' }); assert.equal(v.s, 'twice'); assert.equal(v.w.code, '*127584'); safe(v);
v = await run({ ...APART, [G]: 'T551584,T27584', [C]: 'T2554,T697840,T551583' }); assert.equal(v.s, 'direct', '12:13 PM on 12-25'); assert.ok(asked.length <= 5);
/* the app's own limit is said as that, not as a silent node */
A._reset(); globalThis.fetch = async () => ({ ok: true, json: async () => ({ stats: null }) }); for (let n = 40000; n < 40012; n++) await A.reach(n, () => true).catch(() => 0);
v = await Z.check(n => Z.look(A, n)); assert.equal(v.why, 'busy'); assert.ok(!Z.words(v).code.startsWith('*3'));

/* against a plain model: 6,000 random small worlds. Each end of a link is T (it sends) or R (it only listens). "free" needs: no way for sound from either one to the other. */
let seed = 7, free = 0, joined = 0; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 9973 % n;
for (let i = 0; i < 6000; i++) {
  const ns = [G, C, K, J, 551585, 27583, 700001], T = {}, R = {}, mute = new Set(ns.filter(() => !rnd(12))), quiet = ns.filter(n => n !== G && n !== C && !rnd(6)); for (const n of ns) { T[n] = []; R[n] = []; }
  for (let a = 0; a < ns.length; a++) for (let b = a + 1; b < ns.length; b++) if (!rnd(5)) for (const [x, y] of [[ns[a], ns[b]], [ns[b], ns[a]]]) (quiet.includes(x) || !rnd(15) ? R : T)[x].push(y);
  const looks = async n => mute.has(n) ? null : { ok: true, two: T[n], ears: R[n], mine: false, name: {}, sink: !T[n].length && R[n].length > 0 };
  const way = (x, y) => { const s = new Set([x]), q = [x]; while (q.length) for (const n of T[q.shift()]) if (!s.has(n)) { s.add(n); q.push(n); } return s.has(y); };
  const r = await Z.check(looks), any = way(G, C) || way(C, G);
  if (r.s === 'free') { free++; assert.ok(!any, 'false "not linked" in world ' + i); }
  if (['direct', 'twice', 'hubs'].includes(r.s)) { joined++; assert.ok(any, 'false "linked" in world ' + i); }
}
assert.ok(free > 300 && joined > 500, free + ' free, ' + joined + ' joined');
console.log('grizlink: all passed (' + free + ' apart, ' + joined + ' joined in the random worlds)');
