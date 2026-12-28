// A net that pauses a link: the words on both pages. Run from the repo root:  node dmrptt/test/netpause.test.mjs
// Offline: made-up answers of the hub, a fake clock. Nothing is linked.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url';
process.env.TZ = 'America/Los_Angeles';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), src = p => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
(0, eval)(src('dmrptt/asldir.js')); (0, eval)(src('dmrptt/grizlink.js')); const Z = globalThis.HoldenGriz;
globalThis.document = { addEventListener() {}, hidden: false }; (0, eval)(src('dmrptt/grizlink.js')); const SAY = globalThis.HoldenGriz.say;
const m = { exports: {} }; vm.runInNewContext(src('dmrptt/patchboard.js'), { module: m, Intl, Date, Math, JSON }); const P = m.exports;
const G = 551583, C = 27584, at = (h, mi) => Date.UTC(2026, 11, 29, h + 8, mi) / 1000, sp = s => s.replace(/[\u202f\u00a0]/g, ' '), nm = n => n === G ? 'Grizzly' : 'Corbett', list = a => a.map(nm).join(' and ');
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };
const NET = { from: at(9, 40), to: at(11, 15), name: '5.29 Tech Net' };
const link = (node, back) => ({ node, state: back === undefined ? 'up' : 'connecting', since: back === undefined ? at(8, 0) : at(9, 40) + 2, by: 'KJ7DTS', ...(back === undefined ? {} : { back }) });
const st = (now, links, more) => ({ v: 1, node: 697846, you: 'KJ7DTS', now, ready: true, why: '', links, ends: at(19, 0), hours: [1, 4, 12, 0], job: null, last: null, ...more });
async function see(body, sent) {
  const w = { posts: [], body }, hub = Z.hub({ fetch: async (u, o) => { if (o.method === 'POST') w.posts.push(JSON.parse(o.body)); return { status: o.method === 'POST' ? 202 : 200, json: async () => JSON.parse(JSON.stringify(w.body)) }; }, token: async () => 't', now: () => body.now * 1000, set: () => 0, clear() {}, online: () => true, visible: () => true, change() {}, rid: () => 'test-rid-00000001', tuned: () => 0, name: String, node: () => 697846 });
  hub.open(); await settle(); if (sent) { hub.link([G, C], 4, false, sent); await settle(); }
  w.hub = hub; w.v = hub.view(); w.top = Z.top(null, w.v); w.mid = P.middle({ v: w.v, say: SAY, list }); return w;
}
let n = 0; const t = async (name, f) => { await f(); n++; };

await t('before the net: linked, and it says when it pauses', async () => {
  const w = await see(st(at(9, 0), [link(G), link(C)], { net: NET }));
  assert.equal(w.top.cls, 'ok'); assert.ok(w.top.say.map(sp).includes('Pauses at 9:40 AM for the 5.29 Tech Net, then links again.'), JSON.stringify(w.top.say));
  assert.equal(w.mid.tone, 'ok'); assert.equal(sp(w.mid.sub), 'Pauses at 9:40 AM for the 5.29 Tech Net, then links again.');
});
await t('during the net: paused, no fault, and Unlink stays', async () => {
  const w = await see(st(at(10, 0), [link(G), link(C, at(11, 15))], { net: NET, last: { code: 'net', nodes: [C], at: at(9, 40) } }));
  assert.equal(w.top.head, 'Paused for a net'); assert.equal(w.top.cls, ''); assert.equal(w.top.btn, 'unlink');
  assert.equal(sp(w.top.say[0]), 'Corbett is paused for the 5.29 Tech Net. Your hub links it again at about 11:15 AM.');
  assert.equal(sp(w.mid.head), sp(w.top.say[0])); assert.equal(w.mid.tone, 'plain'); assert.equal(P.dropOf(w.v, null, null, null), null, 'not a red drop');
});
await t('a real drop during a net that does not touch these links says dropped off', async () => {
  const w = await see(st(at(10, 0), [link(G), link(C, at(10, 5))]));
  assert.equal(w.top.head, 'Coming back'); assert.match(w.mid.head, /dropped off/);
});
await t('a drop shortly before the net is still a drop', async () => {
  const w = await see(st(at(9, 30), [link(G), link(C, at(9, 35))], { net: NET }));
  assert.equal(w.top.head, 'Coming back'); assert.match(w.mid.head, /dropped off/);
});
for (const where of ['pair', 'board']) await t('a tap during the net: ' + where, async () => {
  const w = await see(st(at(10, 0), [], { job: { rid: 'test-rid-00000001', state: 'refused', code: 'net', nodes: [G, C], at: at(10, 0), by: 'KJ7DTS' }, last: null }), where);
  assert.equal(w.mid.head, SAY.REFUSE.net); assert.equal(w.mid.tone, 'warn');
  if (where === 'pair') { assert.equal(w.top.head, 'A net is on'); assert.equal(w.top.btn, 'force'); assert.equal(w.top.code, '', 'no phone code'); }
  w.hub.link([G, C], 4, true, where); await settle(); assert.equal(w.posts.at(-1).force, true);
});
await t('the other one tapped: no question for him, no phone code', async () => {
  const w = await see(st(at(10, 0), [], { job: { rid: 'other-rid-0000001', state: 'refused', code: 'net', nodes: [G, C], at: at(10, 0), by: 'KK7ION' } }));
  assert.ok(!w.top || (w.top.btn !== 'force' && !w.top.code));
});
await t('an older hub, and nonsense, say nothing about a net', async () => {
  for (const net of [undefined, null, 5, {}, { from: 9, to: 3 }, { from: 'x', to: 'y', name: 'n' }]) { const w = await see(st(at(9, 0), [link(G), link(C)], { net })); assert.equal(w.v.onair, null); assert.ok(!w.top.say.some(s => /Pauses/.test(s))); }
  const w = await see(st(at(9, 0), [link(G), link(C)], { net: { from: at(9, 40), to: at(11, 15) } })); assert.match(sp(w.top.say.join(' ')), /Pauses at 9:40 AM for the net, then/);
});
await t('history', () => assert.equal(P.eventWords({ kind: 'refused', nodes: [G, C], by: 'KJ7DTS', why: 'net' }, SAY, list).includes('a net was on'), true));
console.log('netpause: ' + n + ' passed');
