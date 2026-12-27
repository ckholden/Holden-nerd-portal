// Tests for own channels (hd2.38): dmrptt/ownch.js, and how the two pages load it. Run from the repo root:  node dmrptt/test/ownch.test.mjs
// Only made-up channels in here.
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const SRC = fs.readFileSync('dmrptt/ownch.js', 'utf8'), WEB = fs.readFileSync('dmrptt/index.html', 'utf8'), PC = fs.readFileSync('dmr/desktop/index.html', 'utf8');
const g = {}; g.window = g; vm.runInNewContext(SRC, g); const H = g.HoldenOwn, plain = x => JSON.parse(JSON.stringify(x));
const T = { net: 'pnw', tg: 99901, name: 'TEST 2' }, NETS = ['tgif', 'bm', 'pnw', 'holden'], H1 = ['─ MINE ─', '#'];
const store = (v = {}) => ({ v, n: 0, getItem: k => (k in v ? v[k] : null), setItem(k, x) { this.n++; v[k] = String(x); } });
let done = 0; const t = (name, f) => { try { f(); done++; } catch (e) { console.log('FAILED ' + name + '\n   ' + e.message); process.exitCode = 1; } };

t('a good entry, and nothing else of it', () => assert.deepEqual(plain(H.check([{ ...T, secret: 1 }], NETS)), [T]));
t('no field, or not a list', () => { for (const x of [undefined, null, {}, 'x', 5, true, T]) assert.deepEqual(plain(H.check(x, NETS)), []); assert.deepEqual(plain(H.check([T], undefined)), []); });
t('bad entries are left out, the good one stays', () => { const bad = [null, 7, 'x', [], {}, { ...T, net: 'xx' }, { ...T, net: 'bctrbo' }, { ...T, net: '__proto__' }, { ...T, tg: '99901' }, { ...T, tg: true }, { ...T, tg: 0 }, { ...T, tg: -1 }, { ...T, tg: 1.5 }, { ...T, tg: 16777216 }, { ...T, tg: NaN }, { ...T, name: '' }, { ...T, name: '   ' },
  { ...T, name: 'A2345678901234567' }, { ...T, name: '<b>x</b>' }, { ...T, name: 'É' }, { ...T, name: 'A\n' }, { ...T, name: 'A_B' }, { ...T, name: 5 }, { net: 'pnw', tg: 99901 }];
  for (const b of bad) assert.deepEqual(plain(H.check([b, T], NETS)), [T], JSON.stringify(b)); });
t('the edges are good', () => { for (const x of [{ ...T, tg: 1 }, { ...T, tg: 16777215 }, { ...T, name: 'A234567890123456' }, { ...T, name: 'a-Z 0' }]) assert.deepEqual(plain(H.check([x], NETS)), [x]); });
t('no doubles, eight at most, the same number on two networks is two channels', () => { assert.deepEqual(plain(H.check([T, { ...T, name: 'OTHER' }], NETS)), [T]); assert.equal(H.check([...Array(12)].map((_, i) => ({ ...T, tg: 99901 + i })), NETS).length, 8); assert.equal(H.check([T, { ...T, net: 'bm' }], NETS).length, 2); });

const cats = () => ({ tgif: [['─ A ─', '#'], ['ONE', 1]], pnw: [['─ REG ─', '#'], ['OREGON', 3141], ['DUP', 99901]], holden: [['─ H ─', '#'], ['HOLDEN 1', 33611]] });
t('MINE is first, once, and goes away again', () => { const c = cats(), was = c.pnw, o = H.make(store()); assert.equal(o.set([T], NETS), true); o.into(c);
  assert.deepEqual(plain(c.pnw), [H1, ['TEST 2', 99901], ['─ REG ─', '#'], ['OREGON', 3141]]); assert.deepEqual(plain(c.tgif), cats().tgif); const one = plain(c.pnw); o.into(c); assert.deepEqual(plain(c.pnw), one); assert.equal(o.set([T], NETS), false);
  assert.equal(o.set(undefined, NETS), true); o.into(c); assert.equal(c.pnw, was); });
t('no own channels: the lists are the very same objects and nothing is stored', () => { const c = cats(), was = { ...c }, s = store(), o = H.make(s); assert.equal(o.set(undefined, NETS), false); o.into(c); o.into(c, 'holden'); for (const k in was) assert.equal(c[k], was[k]); assert.equal(s.n, 0); const l = [1, 2]; assert.equal(o.show('pnw', l), l); assert.equal(o.keep('pnw', l, [3]), l); });
t('a new HOLDEN list from the server keeps MINE', () => { const c = cats(), o = H.make(store()); o.set([{ ...T, net: 'holden' }], NETS); o.into(c); const n = c.holden = [['─ H ─', '#'], ['NEW', 5]]; o.into(c, 'holden'); assert.deepEqual(plain(c.holden), [H1, ['TEST 2', 99901], ['─ H ─', '#'], ['NEW', 5]]); o.set(null); o.into(c); assert.equal(c.holden, n); });
t('only numbers are kept, and another person sees nothing of them', () => { const s = store(), a = H.make(s); a.set([T], NETS); assert.deepEqual(JSON.parse(s.v.hd2_own), ['pnw:99901']); assert.ok(!/TEST/.test(JSON.stringify(s.v)));
  assert.equal(a.hidden('pnw', 99901), false); assert.deepEqual(a.show('pnw', [3141, 99901]), [3141, 99901]);
  const b = H.make(s); assert.equal(b.hidden('pnw', 99901), true); assert.equal(b.hidden('bm', 99901), false); assert.equal(b.name('pnw', 99901), ''); assert.deepEqual(plain(b.show('pnw', [3141, 99901])), [3141]); assert.deepEqual(plain(b.keep('pnw', [3141, 5], [99901, 3141])), [3141, 5, 99901]); b.set([T], NETS); assert.equal(b.name('pnw', '99901'), 'TEST 2'); });
t('a number that everybody has in the list is never left out for others', () => { const s = store(), a = H.make(s), c = cats(); a.set([{ net: 'pnw', tg: 3141, name: 'MY OREGON' }], NETS, c); a.into(c); a.set([{ net: 'pnw', tg: 3141, name: 'MY OREGON' }], NETS, c); assert.equal(H.make(s).hidden('pnw', 3141), false); });
t('storage that is broken, full or off', () => { for (const v of ['{', '5', 'null', '[1,{}]']) assert.equal(H.make(store({ hd2_own: v })).hidden('pnw', 1), false); const o = H.make({ getItem() { throw 1; }, setItem() { throw 1; } }); assert.equal(o.set([T], NETS), true); assert.equal(o.name('pnw', 99901), 'TEST 2'); });
t('where a network goes when nobody uses it', () => assert.deepEqual(['tgif', 'bm', 'pnw', 'bctrbo', 'holden', 'el', 'ysf', 'asl', 'toString'].map(H.idle), [33611, 4000, 4000, 4000, 33611, 0, 0, 0, 0]));
t('the pages load it before their own script, once, with one tag', () => { const w = [...WEB.matchAll(/ownch\.js\?v=([\w.]+)/g)], p = [...PC.matchAll(/ownch\.js\?v=([\w.]+)/g)]; assert.equal(w.length, 1); assert.equal(p.length, 1); assert.equal(w[0][1], p[0][1]); assert.ok(w[0].index < WEB.indexOf('HoldenOwn.make')); assert.ok(p[0].index < PC.indexOf('<script type="module"')); });
console.log(`ownch: ${done} of 13 passed`); if (done !== 13) process.exitCode = 1;
