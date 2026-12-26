// Tests for "Active now" (hd2.30): dmrptt/aslactive.js. Run from the repo root:  node dmrptt/test/aslactive.test.mjs [a saved copy of the page]
// Offline: the page is a small made-up one in the shape of https://stats.allstarlink.org/stats/keyed, and fetch is a fake.
import fs from 'node:fs'; import assert from 'node:assert/strict';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
(0, eval)(read('dmrptt/asldir.js')); (0, eval)(read('dmrptt/find.js')); (0, eval)(read('dmrptt/aslactive.js'));
const A = globalThis.HoldenActive, F = globalThis.HoldenFind;
const row = (n, call, freq, tone, city, links = []) => `<tr>\n  <td><a href="/stats/${n}">${n}</a></td>\n  <td><a target="_blank" href="/stats/${n}/networkMap">Bubble</a></td>\n  <td><a href="/stats/byCallsign?callsign=${call}">${call}</td>\n  <td>${freq}</td>\n  <td>${tone}</td>\n  <td>${city}</td>\n  <td>\n ${links.map(l => `<a href="/stats/${l}">${l}</a>`).join('\n')} </td>\n </tr>`;
const page = rows => `<!doctype html><title>    AllStarLink Keyed Nodes\n</title><h1>AllStarLink Keyed Nodes</h1><h3>${rows.length} Active Calls</h3><table class="table"><thead><th>Node</th></thead>\n<tbody>\n${rows.join('\n')}\n</tbody></table>`;

let r = A.parse(page([row(41001, 'W4AAA', '146.610 -', '103.5', 'London/Ky/USA'), row(41002, 'N6BBB', '145.420 Mhz', '88.5', 'Hemet, California USA', [553311, 41999]), row(41003, 'W7CCC', '146.960-', '', 'Seattle, WA'),
  row(41003, 'W7CCC', '146.960-', '', 'Seattle, WA'), row(41004, ' E2DDD', '000.000', '', 'Ca&ntilde;on &amp; &quot;Sons&quot; &#039;x&#39; &#x202e;&lt;b&gt;'), row(41005, '', 'Hub 2.0', '', ''),
  row(697846, 'KJ7DTS', '', '', 'Bend, OR'), row(697843, 'KJ7DTS', '', '', 'Bend, OR'), row(1999, 'N0X', '', '', ''), row(3191135, 'N0Y', '', '', ''), row('NOCID', 'N0Z', '', '', ''),
  row(41006, 'K9EVIL', '<img src=x onerror=alert(1)><script>alert(2)</script>', '', 'x'.repeat(500))]));
assert.deepEqual(r.map(x => x.node), [41001, 41002, 41003, 41004, 41005, 41006], 'once each; not ours, not private, not EchoLink, not a call');
assert.deepEqual(r[1], { node: 41002, call: 'N6BBB', desc: '145.420 Mhz', city: 'Hemet, California USA' }, 'the linked nodes are not read as the place');
assert.equal(r[3].call, 'E2DDD'); assert.equal(r[3].desc, '', '000.000 is no frequency'); assert.equal(r[3].city, `Ca&ntilde;on & "Sons" 'x' <b>`, 'words only, and no direction tricks');
assert.equal(r[4].call, 'Node 41005'); assert.equal(F.isRf(F.fromAsl(r[4])), false); assert.ok(!/[<>]/.test(r[5].desc)); assert.equal(r[5].city.length, 60);
assert.equal(F.fromAsl(r[2]).name, 'Seattle, WA 146.960 · W7CCC'); assert.ok(F.isRf(F.fromAsl(r[2])) && !F.isRf(F.fromAsl(r[3])));
for (const bad of ['', '<html>502 Bad Gateway</html>', 'Keyed Nodes', page([]).replace('</tbody>', ''), '<title>Keyed Nodes</title><tbody><tr><td>new shape</td></tr></tbody>', null, undefined]) assert.equal(A.parse(bad), null, 'not the page: ' + bad);
assert.deepEqual(A.parse(page([])), [], 'nobody on is an answer, not a fault'); assert.deepEqual(A.parse(page([row(697840, 'KJ7DTS', '', '', '')])), [], 'only our own node: nobody else');

/* West Coast first, the Northwest first of those; every node once */
r = A.parse(page([row(50001, 'W4A', '', '', 'Denton, TX'), row(50002, 'N6B', '', '', 'Lancaster, CA'), row(50003, 'W7C', '', '', 'Bend, OR'), row(50004, 'VE3D', '', '', 'London ON'), row(50005, 'W7E', '', '', 'Spokane, Washington'), row(50006, 'VK6F', '', '', 'Perth WA')]));
let s = A.split(r); assert.deepEqual(s.near.map(x => x.node), [50003, 50005, 50002]); assert.deepEqual(s.far.map(x => x.node), [50001, 50004, 50006]);

/* asked only when told to, and never twice in 30 s, also after a failure */
let now = 1e12, calls = [], answer; const real = Date.now; Date.now = () => now; const tick = () => new Promise(f => setImmediate(f)); let painted = 0; const done = () => painted++;
globalThis.fetch = (u, o) => { calls.push([u, o]); return answer(); }; const ok = h => () => Promise.resolve({ ok: true, text: async () => h });
assert.equal(calls.length, 0, 'loading the file asks nothing'); answer = ok(page([row(50003, 'W7C', '', '', 'Bend, OR')]));
A.load(done); A.load(done); assert.equal(A.view().state, 'load'); await tick(); assert.equal(calls.length, 1); assert.equal(A.view().state, 'ok'); assert.equal(painted, 2);
assert.equal(calls[0][0], 'https://stats.allstarlink.org/stats/keyed'); assert.equal(calls[0][1].credentials, 'omit'); assert.ok(!calls[0][1].headers, 'nothing about him goes with it');
assert.equal(A.settled(), false, 'rows that just came up do not take a tap'); now += 600; assert.equal(A.settled(), true);
now += 28400; A.load(done); await tick(); assert.equal(calls.length, 1); assert.match(A.view().note, /again in 1 second\./); assert.equal(A.view().rows.length, 1, 'the list stays'); assert.equal(A.settled(), false, 'opened again: a leftover tap does not count');
now += 1000; answer = () => Promise.reject(new Error('no signal')); A.load(done); await tick(); assert.equal(calls.length, 2); assert.deepEqual([A.view().state, A.view().rows, A.view().note], ['err', [], ''], 'no old rows after a failure');
now += 29000; A.load(done); assert.equal(calls.length, 2, 'a failure counts too'); now += 1000; answer = () => Promise.resolve({ ok: false, status: 429 }); A.load(done); await tick(); assert.equal(calls.length, 3); assert.equal(A.view().state, 'err');
now += 30000; answer = ok('<html>something else</html>'); A.load(done); await tick(); assert.equal(A.view().state, 'err'); now -= 9e6; answer = ok(page([])); A.load(done); await tick(); assert.deepEqual([calls.length, A.view().state], [5, 'ok'], 'a clock set back does not lock it');
Date.now = real; delete globalThis.fetch;

/* the three new channels and the hub's words */
const WEB = read('dmrptt/index.html'), a0 = WEB.indexOf('const CATALOGS='), CAT = new Function(WEB.slice(a0, WEB.indexOf('\n]};', a0)) + '\n]};return CATALOGS;')(), L = F.build(CAT, ['asl']), get = n => L.find(e => e.id === 'asl:' + n);
assert.deepEqual([2462, 27074, 55553].map(n => [get(n).name, get(n).detail, get(n).kind]), [['Seattle 146.96 · WW7PSR', 'Washington', 'rep'], ['NWLINK hub', 'Spirit Lake, Idaho', 'hub'], ['Parrot+', 'tells you your level', 'test']]);
for (const [q, n] of [['ww7psr', 2462], ['seattle', 2462], ['nwlink', 27074], ['spirit lake', 27074], ['parrot+', 55553]]) assert.ok(F.search(L, q).some(e => e.id === 'asl:' + n), q);
assert.ok(!F.search(L, 'oregon').some(e => ['asl:2462', 'asl:27074'].includes(e.id)), 'neither is in Oregon'); assert.ok(!F.group(L, 'home').some(e => e.id === 'asl:2462'));
assert.match(F.who(get(55553)).join(' '), /Anyone else connected/); assert.match(F.who(get(2002))[0], /Only you/);
assert.ok(!CAT.asl.some(([t]) => /N7LF/.test(t) && /Grizzly/i.test(t)), 'nothing of N7LF claims Grizzly'); assert.ok(get(551583) && get(2554).air);
if (process.argv[2]) { const v = A.parse(read(process.argv[2])), p = A.split(v), says = +/(\d+) Active Calls/.exec(read(process.argv[2]))[1]; console.log('saved page: it says ' + says + ', read ' + v.length + '; West Coast: ' + p.near.map(x => x.node + ' ' + x.city).join(' | ')); }
console.log('aslactive: all checks passed');
