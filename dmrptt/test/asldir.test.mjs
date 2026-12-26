// Tests for dmrptt/asldir.js (hd2.21). Run from the repo root:  node dmrptt/test/asldir.test.mjs
// Offline: the stats API is faked. Nothing is tuned or sent.
import fs from 'node:fs';
import assert from 'node:assert/strict';
let calls = [], nodes = {};
globalThis.fetch = async (u) => { const n = +String(u).split('/').pop(); calls.push(n);
  if (nodes[n] === 'fail') throw new Error('net'); return { ok: true, json: async () => nodes[n] || { stats: null, node: {} } }; };
(0, eval)(fs.readFileSync('dmrptt/asldir.js', 'utf8').replace(/\r/g, ''));
const A = globalThis.HoldenASL, now = () => String(Math.floor(Date.now() / 1000));
const ln = (name, callsign, node_frequency, Location) => ({ name, callsign, node_frequency, server: { Location } });
const st = (linked, extra = {}) => ({ stats: { data: { time: now(), nodes: linked.map(x => 'T' + x.name).join(','), linkedNodes: linked, ...extra } } });
const hub = ln(2554, 'N7LF', '', 'Portland, Oregon'), grz = ln(551583, 'K7RPT', '147.040/440.550 (+)', 'Prineville, OR'),
  cor = ln(27584, 'N7LF', '145.410', 'Corbett, Oregon'), hr = ln(27583, 'N7LF', '145.150', 'Hood River, Oregon'),
  td = ln(27587, 'N7LF', '145.190', 'The Dalles, Oregon'), lv = ln(27953, 'WR7NV', '449.650', 'Las Vegas NV'), me = ln(697840, 'KJ7DTS', '', 'Powell Butte, OR');
nodes = { 551583: st([hub, me]), 2554: st([td, hr, cor, lv, grz]), 27584: st([hub]), 27583: st([hub]), 27587: st([hub]), 27953: st([hub]) };

let r = await A.reach(551583), t = A.sentence(r);
assert.deepEqual(r.links.map(l => l.node).sort(), [2554, 27583, 27584, 27587, 27953], 'follows the hub, leaves out itself and our own node');
assert.equal(r.mine, true, 'says that one of our own nodes was left out'); assert.ok(!t.includes('697840') && !t.includes('maybe'), 'the sentence is unchanged');
assert.equal(r.partial, false); assert.ok(calls.length <= 6 && !calls.includes(697840));
for (const w of ['Corbett 145.410', 'Hood River 145.150', 'The Dalles 145.190', 'Las Vegas']) assert.ok(t.includes(w), w + ' in: ' + t);
const n = calls.length; await A.reach(551583); assert.equal(calls.length, n, 'cached');
assert.ok(t.startsWith('Talking also goes out on: '), t);
A._reset(); calls = []; nodes[27953] = st([]); nodes[9] = st([hub, hr, lv], { nodes: 'R2554,C27583,T27953' }); r = await A.reach(9);
assert.deepEqual(r.links.map(l => l.node), [27953], 'only the two-way link counts'); assert.deepEqual(calls, [9, 27953], 'one-way links are not followed');
nodes[27953] = st([hub]);
A._reset(); calls = []; nodes[10] = st([hub], { nodes: 'R2554' }); r = await A.reach(10); t = A.sentence(r);
assert.deepEqual(calls, [10], 'a listen-only link is not followed'); assert.match(t, /^No two-way links\. Listening only.*N7LF Portland/); assert.ok(!/goes out on/.test(t));
A._reset(); calls = []; r = await A.reach(551583, () => true); assert.deepEqual(calls, [551583], 'abandoned look stops'); assert.equal(r.partial, true);
A._reset(); calls = []; for (let i = 0; i < 20; i++) await A.reach(900000 + i).catch(() => {}); assert.equal(calls.length, 12, 'minute budget');

A._reset(); nodes[2554] = 'fail'; r = await A.reach(551583);
assert.ok(r.ok && r.partial && A.sentence(r).includes('maybe others'), 'a failed hop is never shown as complete');
A._reset(); nodes[551583] = 'fail'; await assert.rejects(A.reach(551583));
A._reset(); nodes[5] = st([]); assert.match(A.sentence(await A.reach(5)), /^Not linked/);
A._reset(); nodes[5] = st([hub], { time: String(Date.now() / 1000 - 7200) }); assert.match(A.sentence(await A.reach(5)), /unknown/, 'old report = unknown');
A._reset(); assert.match(A.sentence(await A.reach(6)), /unknown/, 'no report = unknown');
A._reset(); nodes[7] = st(Array.from({ length: 33 }, (_, i) => ln(400000 + i, 'X', '146.' + i, 'City' + i + ', OR'))); calls = [];
r = await A.reach(7); assert.equal(calls.length, 1); assert.match(A.sentence(r), /and 27 more \(maybe others\)/);
A._reset(); nodes[8] = { stats: { data: { time: now(), nodes: 'T12345', linkedNodes: [] } } };
assert.deepEqual((await A.reach(8)).links.map(l => l.node), [12345], 'a link with no directory record still counts'); 

const rows = A.parse(fs.readFileSync('dmrptt/asldir.txt', 'utf8').replace(/\r/g, '')), top = q => A.find(rows, q).rows.map(x => x.node);
assert.ok(rows.length > 10000); assert.ok(top('n7lf').includes(2554) && top('n7lf').includes(27585)); assert.ok(top('n7lf corbett').includes(27584) && top('n7lf corbett').includes(27585));
assert.ok(top('prineville').includes(551583)); assert.ok(top('145.41').includes(27584)); assert.ok(top('K7RPT').includes(551583));
assert.equal(top('zzzzzz').length, 0); assert.ok(A.find(rows, 'repeater').rows.length <= 25);
for (const [q, w] of [['27584', false], ['14', false], ['n7', false], ['n7lf', true], ['147.04', true]]) assert.equal(A.wants(q), w, q);

const w = (call, city) => A.west({ call, city });
for (const c of ['Corbett, Oregon', 'Prineville, OR', 'Vancouver, WA', 'Tacoma, Washington', 'Bakersfield/CA', 'San Diego,California USA', 'Los Angeles', 'Ontario, California USA']) assert.ok(w('N7X', c), c);
for (const [k, c] of [['VK6RNC', 'Whiteman Park WA'], ['VE3DLH', 'Orillia, ON, CA'], ['K9LE', 'Washington, IL'], ['K3WS', 'Washington, DC'], ['N5X', 'Austin, TX'], ['W0X', 'Kansas City, MO']]) assert.ok(!w(k, c), c);
const f1 = A.find(rows, 'hub', true), f2 = A.find(rows, 'hub'); assert.ok(f1.rows.every(A.west) && f1.away > 0 && f1.total + f1.away === f2.total);

/* both pages carry the same AllStar list, and Joel's nodes are in it */
const cat = p => { const s = fs.readFileSync(p, 'utf8').replace(/\r/g, ''), a = s.indexOf('const CATALOGS={asl:['); return s.slice(a, s.indexOf('],ysf:[', a)); };
assert.equal(cat('dmrptt/index.html'), cat('dmr/desktop/index.html'));
for (const x of [2554, 27583, 27584, 27585, 27586, 27587, 551583]) assert.ok(cat('dmrptt/index.html').includes(',' + x + ']'), 'catalog ' + x);
console.log('asldir: all checks passed');
