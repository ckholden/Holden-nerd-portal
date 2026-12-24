// Tests for Near me (hd2.26): dmrptt/nearme.js + dmrptt/neardata.js. Run from the repo root:  node dmrptt/test/nearme.test.mjs
// Offline: the AllStarLink API is a stub. Nothing is tuned, linked or transmitted.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const SRC = read('dmrptt/nearme.js'), DATA = read('dmrptt/neardata.js'), WEB = read('dmrptt/index.html');
(0, eval)(read('dmrptt/asldir.js')); (0, eval)(DATA); (0, eval)(SRC);
const N = globalThis.HoldenNear, D = globalThis.HoldenNearData, A = globalThis.HoldenASL, by = Object.fromEntries(D.reps.map(r => [r.n, r]));
const town = n => { const t = D.towns.find(x => x[0] === n); return { name: n, lat: t[1], lon: t[2] }; };
const road = n => ({ name: n, pts: D.stretches.find(x => x.name === n).pts });

/* ---- what ships ---- */
assert.ok(D.reps.length >= 45); assert.ok(!/repeaterbook|https?:|@|token|password|KJ7DTS|69784[0-6]/i.test(DATA), 'only public listing facts');
for (const r of D.reps) assert.ok(!N.ours(r.n) && r.f.length && r.place);
const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/ .*/g, '');
assert.ok(!code.includes('*71') && !/disconnect[- ]all/i.test(code), 'no disconnect-all');
assert.ok(!/innerHTML|localStorage|sessionStorage|WebSocket|XMLHttpRequest|fetch\(|sendBeacon|watchPosition|chanGo|doTune|txOn|cmd:/.test(code), 'saves nothing, sends nothing of its own, tunes nothing');
assert.equal(code.split('getCurrentPosition').length - 1, 1); assert.equal(code.split('locate()').length - 1, 2, 'location: the open tap (and the button), nowhere else');
assert.ok(!/reach\([^)]*(lat|lon|from)/.test(code));
assert.ok(WEB.indexOf('asldir.js?v=') < WEB.indexOf('neardata.js?v=') && WEB.indexOf('neardata.js?v=') < WEB.indexOf('nearme.js?v='));
assert.ok(WEB.includes('if(quickArm<0&&window.HoldenNear)HoldenNear.button(box);') && WEB.includes('if(window.HoldenNear)HoldenNear.close();'));

/* ---- distance ---- */
const ids = (from, k = 4) => N.rank(D.reps, from).slice(0, k).map(o => o.r.n);
assert.ok(Math.abs(N.miles(town('Portland'), town('Bend')) - 121) < 3, 'Portland to Bend is about 121 miles');
assert.deepEqual([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([y, x]) => N.dir({ lat: 45, lon: -121 }, { lat: 45 + y * .1, lon: -121 + x * .1414 })), ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
assert.deepEqual(ids(town('Corbett'), 2), [27584, 27585]); assert.equal(ids(town('Hood River'), 1)[0], 27583); assert.equal(ids(town('The Dalles'), 1)[0], 27587); assert.equal(ids(town('Maupin'), 1)[0], 27586);
assert.ok(ids(town('Bend'), 3).includes(48369));
let r = N.rank(D.reps, town('Bend')); for (let i = 1; i < r.length; i++) assert.ok(r[i].mi === null || r[i].mi >= r[i - 1].mi, 'closest first');
assert.deepEqual(r.slice(-2).map(o => o.r.n).sort(), [59538, 671331], 'no known place: last'); assert.ok(r.slice(0, -2).every(o => o.mi !== null));
r = N.rank(D.reps, road('US-197: The Dalles to Maupin')); assert.deepEqual(r.slice(0, 2).map(o => [o.r.n, Math.round(o.mi), o.dir]), [[27586, 7, ''], [27587, 9, '']], 'same miles as the data check');
assert.deepEqual([.4, 1.2, 1.6, 11].map(N.farSay), ['under 1 mile', '1 mile', '2 miles', '11 miles']);
assert.equal(N.rank(D.reps, null).length, D.reps.length); assert.equal(N.rank(D.reps, null)[0].mi, null);

/* ---- typing ---- */
const m = q => N.match(q).map(x => x.n);
assert.deepEqual(m('corbett'), [27584, 27585]); assert.deepEqual(m('145.41'), [27584]); assert.deepEqual(m('145.410 MHz'), [27584]); assert.deepEqual(m('node 27583'), [27583]); assert.equal(m('n7lf').length, 5);
assert.deepEqual(m('hood river, oregon repeaters'), [27583]); assert.deepEqual(m('zzz'), []); assert.equal(m('').length, D.reps.length);
assert.ok(N.places('madras').some(p => p.name === 'Madras' && p.lat) && N.places('madras').some(p => p.pts)); assert.equal(N.places('the dalles')[0].name, 'The Dalles'); assert.equal(N.places('goldendale wa')[0].name, 'Goldendale, WA');
assert.ok(N.places('us-97').every(p => p.pts) && N.places('us-97').length); assert.deepEqual(N.places('145.41'), []); assert.deepEqual(N.places('be'), []);
assert.deepEqual(['27584', ' 2554 ', '3191135', '1999', '0027584', '697', 'abc', '12345678', '2*3', ''].map(N.typedNode), [27584, 2554, 3191135, 0, 0, 0, 0, 0, 0, 0]);

/* ---- frequency words: never a guess ---- */
const F = (n, i = 0) => { const f = by[n].f[i]; return [...N.facts(f), N.mark(f).t]; };
assert.deepEqual(F(27584), ['\u2212 offset', 'tone 100.0', 'Confirmed']); assert.deepEqual(F(27586), ['offset not confirmed', 'tone 100.0', 'Owner\u2019s listing only']);
assert.deepEqual(F(48369), ['\u2212 offset', 'tone 162.2', 'Confirmed']); assert.deepEqual(F(551583, 1), ['+ offset', 'tone 114.8', 'Confirmed']);
assert.deepEqual(F(29626), ['+ offset', 'tone 162.2', 'Check this: other sources list a different frequency']); assert.deepEqual(F(57540), ['+ offset', 'DCS 606', 'Check this: other sources list a different tone']);
assert.deepEqual(F(50214), ['+ offset', 'tone not confirmed', 'Owner\u2019s listing only']); assert.deepEqual(F(543260), ['\u2212 offset', 'no tone', 'Confirmed']);
assert.deepEqual(F(536180), ['\u2212 offset', 'tone not confirmed', 'Frequency and offset confirmed']);
for (const x of D.reps) for (const f of x.f) { assert.equal(N.mark(f).t === 'Confirmed', f.ok.length === 3 && !f.dis); assert.equal(N.facts(f)[0] === 'offset not confirmed', !f.off); assert.equal(N.facts(f)[1] === 'tone not confirmed', !f.tone); }

/* ---- linked, not linked, can't tell ---- */
const L = (all, o = {}) => N.look({ ok: true, partial: false, links: all.map(n => ({ node: n })), ears: (o.ears || []).map(n => ({ node: n })), ...o.r }, o.near && { near: Object.fromEntries(o.near.map(n => [n, 1])) });
/* near = given: a full look (its links were followed too). far = the first look only, one request */
const part = { r: { partial: true }, near: [] }, far = { r: { partial: true } }, dead = N.look({ ok: false, links: [], ears: [], partial: true });
const J = (x, t, xs, ts, who) => N.judge(x, t, xs, ts, who), S = (...a) => J(...a).s;
const keys = (x, t, xs, ts, who) => { const v = J(x, t, xs, ts, who), a = N.advice(x, t, v); return { ...a, s: v.s, now: a.keys.map(k => k[0] + k[1]), later: a.more.map(k => k[0] + k[1]) }; };
const C = 27584, HR = 27583, BEND = 48369, LB = 29627;
assert.equal(S(HR, C, null, null), 'unknown'); assert.equal(S(HR, C, L([2554], part), null), 'unknown'); assert.equal(S(HR, C, dead, dead), 'unknown');
assert.equal(S(HR, C, L([C]), null), 'linked'); assert.equal(S(HR, C, null, L([2554, HR], part)), 'linked', 'seen from either end');
assert.equal(S(HR, C, L([2554], part), L([2554], part)), 'linked', 'both on the same hub'); assert.equal(S(HR, C, L([]), L([HR])), 'linked', 'if the two reports disagree, no connect code');
assert.equal(S(BEND, C, L([]), null), 'free'); assert.equal(S(BEND, C, L([575350]), L([2554], part)), 'free'); assert.equal(S(BEND, C, L([575350], part), L([2554], part)), 'unknown', 'absent from an unfinished answer proves nothing');
assert.equal(S(BEND, C, L([], { ears: [C] }), null), 'unknown', 'one-way or still connecting');
/* a one-way or still connecting link, anywhere on the side that would be the proof, proves nothing */
assert.equal(S(HR, C, L([], { ears: [2554] }), L([2554], part)), 'unknown', 'it only listens to Corbett\u2019s hub'); assert.equal(S(HR, C, L([], { ears: [2554] }), null), 'unknown');
assert.equal(S(BEND, C, L([575350], { ears: [61000] }), L([2554], part)), 'unknown'); assert.equal(S(BEND, C, L([575350]), L([2554], { ears: [575350] })), 'unknown', 'seen from the far side');
/* private numbers (under 2000) are used again on many systems: the same one on both sides is not a link, and not proof of none */
assert.equal(S(551581, 45751, L([1999]), L([1999])), 'unknown'); assert.equal(J(551581, 45751, L([1999]), L([1999])).there.n, 1); assert.equal(S(551581, 45751, L([1999], { near: [] }), L([])), 'free', 'the other side is complete'); assert.equal(S(C, C, null, null), 'same');
for (let n = 697840; n <= 697846; n++) { assert.equal(S(BEND, n, L([]), L([])), 'ours'); assert.deepEqual(N.advice(BEND, n, J(BEND, n)).keys, []); }

/* ---- which keys may show ---- */
let k = keys(HR, C, null, L([2554, HR], { ...part, near: [2554] })); assert.equal(k.head, 'Already linked, just talk'); assert.deepEqual([k.now, k.later, k.gate], [['*70'], [], ''], 'linked through a hub: no codes to connect or drop');
k = keys(HR, C, L([C]), null); assert.deepEqual([k.now, k.later], [['*70', '*127584'], []]); assert.match(k.keys[1][2], /only if you made this link/);
k = keys(BEND, C, L([]), L([2554, HR, 543260], part)); assert.deepEqual([k.now, k.later], [['*70', '*327584', '*127584', '*227584'], []]); assert.match(k.say.join(' '), /joins at least 3 other nodes on that side\. There may be a large hub behind it\./);
/* what is linked to THIS repeater comes along too */
assert.match(keys(BEND, C, L([575350], part), L([])).say.join(' '), /^This repeater is already linked to at least 1 other node\. They would join too\.$/); assert.match(keys(BEND, C, L([575350]), L([])).say.join(' '), /linked to 1 other node\. It would join too\.$/);
assert.match(keys(BEND, C, null, L([])).say.join(' '), /can\u2019t see what this repeater is linked to/); assert.deepEqual(keys(BEND, C, L([]), L([])).say, ['Listen first, then connect.']);
/* "not linked" is not enough: until the links behind both sides were followed there is no code on the screen */
assert.equal(S(BEND, C, L([]), L([2554], far)), 'unknown'); assert.equal(S(BEND, C, L([575350], far), L([])), 'unknown');
k = keys(BEND, C, null, null); assert.equal(k.head, 'Can\u2019t tell if they are linked'); assert.deepEqual([k.now, k.later], [['*70'], ['*327584', '*127584', '*227584']]); assert.match(k.say.join(' '), /own number first, 48369\. If it then names 27584, just talk\. If it names any other node, they may already be linked\. Don\u2019t connect\./); assert.equal(k.gate, 'It named no other nodes. Show the codes');
k = keys(HR, C, null, null); assert.match(k.say.join(' '), /probably still are/, 'no signal in the Gorge: the usual link is mentioned'); assert.ok(k.gate);
assert.doesNotMatch(keys(BEND, C, null, null).say.join(' '), /probably/);
/* large hub */
const KNOWN = { s: 'ok', call: 'W7XYZ' };
k = keys(LB, C, L([29332], part), L([2554], part)); assert.equal(k.s, 'unknown'); assert.match(k.say.join(' '), /linked to at least 1 other node now, and we can\u2019t see everything behind them/); assert.match(k.say[0], /^Stop and think: one of these is on the Alaska hub, over 40 nodes\. Linking would join all of them\.$/); assert.deepEqual(k.now, ['*70']); assert.ok(k.gate);
k = keys(LB, C, L([29332]), L([2554])); assert.equal(k.s, 'free'); assert.deepEqual([k.now, k.gate], [['*70'], 'I understand. Show the codes'], 'warning first, codes after one more tap');
k = keys(LB, C, null, null); assert.match(k.say[0], /was on the Alaska hub when this list was made/); assert.match(keys(BEND, LB, L([]), null).say[0], /Alaska/, 'the hub on the far side counts too'); assert.match(keys(BEND, 29332, L([]), null).say[0], /Alaska/);
k = keys(LB, C, L([]), L([2554], part)); assert.doesNotMatch(k.say.join(' '), /Alaska/, 'it has left the hub, and we can see that'); assert.ok(k.now.includes('*327584'));
assert.match(keys(BEND, 61234, L([]), L(Array.from({ length: 45 }, (_, i) => 40000 + i), part), KNOWN).say[0], /a large hub/); assert.match(keys(BEND, 61234, L([]), L([], { ears: [29332] }), KNOWN).say[0], /Alaska/, 'one-way to the hub counts'); assert.match(keys(29626, LB, null, null).say.join(' '), /probably still are/);
/* PRA */
for (const a of [[503747, C, null, null], [BEND, 503747, L([]), null], [BEND, 47178, L([]), null], [BEND, 61234, L([]), L([47178], part)], [BEND, 61234, L([]), L([]), { s: 'ok', call: 'AB7BS' }], [BEND, 400453, null, null, { s: 'none', call: '' }], [BEND, 49972, L([]), L([]), KNOWN], [BEND, 48329, L([]), null, { s: 'fail', call: '' }], [BEND, C, L([575350]), L([2554, 47178], part)]]) {
  k = keys(...a); assert.equal(k.s, 'owner', a.slice(0, 2)); assert.deepEqual([k.now, k.later, k.gate], [['*70'], [], '']); assert.match(k.say[0], /owner\u2019s approval/); }
/* a typed node we know nothing about */
const pra = D.groups.find(g => g.includes(47178)); assert.ok(pra.length >= 34 && [400453, 49972, 501826, 501827, 503747, 48020, 48329].every(n => pra.includes(n)), 'every node on the PRA hub that day');
for (const n of pra) for (const who of [undefined, { s: 'none', call: '' }, KNOWN]) for (const ts of [null, dead, L([])]) assert.equal(S(BEND, n, L([]), ts, who), 'owner', 'PRA node ' + n);
assert.equal(S(BEND, 61234, L([]), null, KNOWN), 'unknown'); assert.match(keys(BEND, 61234, L([]), null, KNOWN).say.join(' '), /PRA repeater needs/); assert.equal(S(BEND, 61234, L([]), L([]), KNOWN), 'free');
for (const s of ['wait', 'none', 'fail']) for (const ts of [null, dead]) { k = keys(BEND, 61234, L([]), ts, { s, call: '' }); assert.deepEqual([k.s, k.now, k.later, k.gate], ['whose', ['*70'], [], ''], 'nobody can say whose node it is: ' + s); assert.match(k.say[0], /can\u2019t tell whose node this is/); }
assert.equal(S(BEND, 61234, L([]), L([]), { s: 'wait', call: '' }), 'whose', 'the callsign is still being looked up'); assert.equal(S(BEND, 61234, L([]), L([]), { s: 'fail', call: '' }), 'unknown', 'seen, but not named: one more step first'); assert.equal(S(BEND, 2554, L([]), null), 'free', 'the listed hubs are known');
/* direct two-way links as AllStarLink published them on 2026-12-24 */
const SNAP = {"2295":[29332],"2554":[27587,543260,27953,27583,27584],"2626":[28680,2627,52642,53328],"27583":[2554],"27584":[2554],"27587":[2554],"27591":[543260],"29332":[129321,129322,129323,129324,2295,27133,28353,28855,29265,29626,29627,3558350,3566221,3566871,3731783,40156,40535,40801,40806,41929,41952,420170,42580,45792,47845,47885,49075,510562,514720,51575,51765,52407,52879,529022,529024,53243,53556,56304,56895,56996,57129,57307,57980,58683,622290,63791,63910,69554,696180],"29626":[29332],"29627":[29332],"41441":[42947],"42433":[472921],"44180":[45751,50716,43585],"45751":[44180],"47178":[485637,49972,494832,485633,400453,400471,48020,400456,40049,40050,49971,400457,400445,48659,400450,501826,501827,49296,400459,400458,50018,50019,47149,400448,400451,400454,400455,400452,400444,503747,485639,400446,400449],"48329":[48020],"48369":[575350],"48599":[27133],"50093":[42232],"50716":[44180],"54094":[54189],"54189":[542109,54166,54094,542107,542108,28442,542100,542102,56963,548950,57749,472921],"55186":[543260],"57387":[1100],"57540":[575357],"58734":[523320],"66581":[523320],"66760":[678354,684120,44310,59980],"270674":[271840],"472921":[42433,54189],"503747":[47178],"507410":[507417,27339,50895],"536181":[536183],"536183":[60259,48847,57836,42137,536182,536181],"542100":[54189],"542102":[54189],"542107":[54189],"542108":[54189],"543260":[630212,3191135,551584,62585,68640,27591,671333,2554,45305,55867,55186,512330,467178,671337,1200],"548950":[54189],"548953":[47691],"551580":[551585],"551581":[1999],"551582":[1998],"560780":[403762],"560782":[2627],"575353":[575357],"575355":[575357],"575357":[575355,575353,57540],"662970":[662971],"671333":[543260],"676520":[676521],"676521":[676520],"27953":[2554],"48020":[47178,48329],"630212":[543260]};
/* the build-day snapshot: for every two listed repeaters that were linked, *70 on either one named another node, so with no live
   data the words must send him away from the codes. This is what app_rpt says on *70: its own number, then its DIRECT links only. */
let pairs = 0, indirect = 0; const near = {};
for (const [a, l] of Object.entries(SNAP)) for (const b of l) { (near[a] ??= new Set()).add(b); (near[b] ??= new Set()).add(+a); }
const reachAll = a => { const s = new Set([a]), q = [a]; while (q.length) for (const b of near[q.pop()] || []) if (!s.has(b)) { s.add(b); if (b >= 2000) q.push(b); } return s; };
for (const x of D.reps) { const all = reachAll(x.n); for (const t of D.reps) if (t.n !== x.n && all.has(t.n)) { pairs++;
  const heard = [...near[x.n]].filter(n => n !== x.n); if (!heard.includes(t.n)) indirect++; assert.ok(heard.length > 0, x.n + ' names something');
  k = keys(x.n, t.n, null, null); if (k.s === 'owner') continue; assert.equal(k.s, 'unknown'); assert.deepEqual(k.now, ['*70']); assert.match(k.gate, /^It named no other nodes\./); assert.match(k.say.join(' '), /names any other node, they may already be linked\. Don\u2019t connect/); assert.match(k.say.join(' '), /probably still are/, x.n + ' > ' + t.n); } }
assert.ok(pairs >= 40 && indirect >= 20, pairs + ' ' + indirect); assert.match(keys(671333, C, null, null).say.join(' '), /probably still are/);
k = N.advice(BEND, C, { s: 'wait' }); assert.deepEqual(k.keys.map(x => x[0]), ['*70']); assert.equal(k.gate, '');
/* sweep: a connect or listen code never shows for linked, owner, checking, ours, same, and never before the *70 step elsewhere */
const looks = [null, dead, L([]), L([C]), L([2554], part), L([29332], part), L([47178]), L([2554, 29332, HR, BEND], part)]; let n = 0;
for (const x of D.reps) for (const t of [...D.reps.map(q => q.n), 2554, 29332, 47178, 61234, 697841]) for (const a of looks) for (const b of looks) { const v = J(x.n, t, a, b, KNOWN), q = N.advice(x.n, t, v), all = q.keys.concat(q.more); n++;
  assert.ok(all.every(c => ['*70', '*3', '*1', '*2'].includes(c[0]) && (c[0] === '*70' ? c[1] === '' : c[1] === t)));
  if (!['free', 'unknown'].includes(v.s)) assert.ok(!all.some(c => c[0] === '*3' || c[0] === '*2'), v.s); else { assert.equal(q.keys[0][0], '*70'); assert.equal(!!q.gate, v.s === 'unknown' || !!v.big); assert.equal(q.keys.some(c => c[0] === '*3'), !q.gate); } }

/* ---- through the real asldir.js, sharing its limits: 6 requests a look, 12 a minute ---- */
const now = () => Math.floor(Date.now() / 1000), NET = {}; let asked = [];
const node = (a, links) => { const l = links.map(x => /^\d/.test(x) ? 'T' + x : x); NET[a] = { stats: { data: { time: now(), nodes: l.join(','), linkedNodes: l.map(x => ({ name: x.slice(1) })) } } }; };
globalThis.fetch = u => { const i = +u.split('/').pop(); asked.push(i); return NET[i] ? Promise.resolve({ ok: true, json: () => Promise.resolve(NET[i]) }) : Promise.reject(new Error('down')); };
node(C, [2554]); node(2554, [C, HR]); node(HR, [2554]); node(BEND, []); A._reset();
const c = N.look(await A.reach(C), N.look(await A.reach(C, () => true))), h = N.look(await A.reach(HR, () => true)); assert.equal(S(HR, C, h, c), 'linked'); assert.equal(J(HR, C, h, c).near, false); assert.equal(S(BEND, C, N.look(await A.reach(BEND, () => true)), null), 'free');
/* the reviewers' cases, through the real asldir.js */
const one = async n => N.look(await A.reach(n, () => true)), full = async n => { const f = await one(n); return f.deep ? f : N.look(await A.reach(n), f); };
node(2554, [C]); for (const l of ['R2554', 'C2554']) { A._reset(); node(HR, [l]); k = keys(HR, C, await full(HR), await full(C)); assert.equal(k.s, 'unknown', l); assert.ok(k.gate && !k.now.includes('*327584')); } node(HR, [2554]); node(2554, [C, HR]);
A._reset(); node(551581, [1999]); node(45751, [1999]); assert.equal(S(551581, 45751, await full(551581), await full(45751)), 'unknown', 'T1999 on both');
A._reset(); node(BEND, [697840]); node(C, [697840]); assert.equal(S(BEND, C, await full(BEND), await full(C)), 'unknown', 'a path through our own node may exist'); assert.ok(!JSON.stringify(keys(BEND, C, await full(BEND), await full(C))).includes('69784'));
A._reset(); node(BEND, [697840]); node(C, []); assert.equal(S(BEND, C, await full(BEND), await full(C)), 'free', 'the other side is complete'); node(BEND, []); node(C, [2554]);
A._reset(); node(551583, []); node(48599, [27133]); node(27133, [48599, 29332]); node(29332, [27133, 29626, 29627]); assert.equal(S(551583, 48599, await one(551583), await one(48599), KNOWN), 'unknown', 'one hop is not enough');
k = keys(551583, 48599, await full(551583), await full(48599), KNOWN); assert.match(k.say[0], /is on the Alaska hub/); assert.deepEqual(k.now, ['*70'], 'the hub behind the next node is found'); assert.ok(k.gate);
A._reset(); node(61500, [61501]); node(61501, [61500, 47178]); node(47178, [61501]); k = keys(551583, 61500, await full(551583), await full(61500), KNOWN); assert.deepEqual([k.s, k.later], ['owner', []], 'PRA behind the next node');
A._reset(); await full(BEND); await full(C); await one(HR);
const before = asked.length; await A.reach(HR, () => true); assert.equal(asked.length, before, 'a fresh answer is not asked for twice');
A._reset(); asked = []; for (let i = 0; i < 20; i++) await A.reach(50000 + i, () => true).catch(() => 0); assert.equal(asked.length, 12, 'the shared budget holds');

/* ---- the screen's own order of work: in a stand-in page the codes wait for the deep look and for the callsign ---- */
assert.match(code, /function unsettled\(\) \{ return !gone\(\) && !\{ linked: 1, owner: 1 \}/); assert.match(code, /z-index:44;/); assert.ok(!code.includes('z-index:48'));
assert.match(SRC, /where you were at ' \+ clock\(f\.at\)/);
console.log('nearme: all checks passed (' + D.reps.length + ' repeaters, ' + n + ' combinations)');
