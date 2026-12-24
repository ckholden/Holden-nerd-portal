// Tests for the Find screen (hd2.24): dmrptt/find.js, and the one-tune-per-tap rule in dmrptt/index.html.
// Run from the repo root:  node dmrptt/test/find.test.mjs
// Offline: the socket is a fake that only records. Nothing is tuned, linked or transmitted.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
(0, eval)(read('dmrptt/asldir.js')); (0, eval)(read('dmrptt/find.js'));
const F = globalThis.HoldenFind, A = globalThis.HoldenASL, WEB = read('dmrptt/index.html');
const a0 = WEB.indexOf('const CATALOGS='), CAT = new Function(WEB.slice(a0, WEB.indexOf('\n]};', a0)) + '\n]};return CATALOGS;')();
const ALL = ['holden', 'tgif', 'bm', 'pnw', 'bctrbo', 'el', 'ysf', 'asl'], L = F.build(CAT, ALL);
const ids = (q, o) => F.search(L, q, o).map(e => e.id), get = k => L.find(e => F.has(e, k));

/* ---- names come from the live rows ---- */
assert.deepEqual(F.parse('asl', 'K7RPT 147.04 Grizzly Mtn, Prineville (repeater)'), { name: 'Grizzly Mtn 147.04 · K7RPT', detail: 'Prineville', kind: 'rep', off: false });
assert.deepEqual(F.parse('asl', 'W7OSL 443.501 Madras (repeater, often offline)'), { name: 'Madras 443.501 · W7OSL', detail: '', kind: 'rep', off: true });
assert.equal(F.parse('asl', 'East Coast Reflector, W2ECR (hub)').name, 'East Coast Reflector');
assert.equal(F.parse('ysf', 'Europelink (Europe, busy)').name, 'Europelink (Europe, busy)');
assert.equal(F.parse('tgif', 'HOLDEN1 (family) ⭐').name, 'HOLDEN1 (family)');
assert.equal(get('el:9999').kind, 'test'); assert.equal(get('pnw:9998').kind, 'test');
for (const e of L) assert.ok(e.name && !/undefined|\(repeater|\(hub|⭐/.test(e.name), e.id + ' name: ' + e.name);

/* ---- every channel is reachable; headings, Disconnect and Leave TG are not channels ---- */
const want = []; for (const n of ALL) for (const r of CAT[n]) if (r[1] !== '#' && r[1] > 0 && r[1] !== 4000) want.push(n + ':' + r[1]);
for (const k of want) assert.ok(get(k), 'missing ' + k);
assert.ok(!L.some(e => e.ways.some(w => !(w.tg > 0) || w.tg === 4000)));

/* ---- only the networks this account has ---- */
assert.deepEqual([...new Set(F.build(CAT, ['tgif']).flatMap(e => e.ways.map(w => w.net)))], ['tgif']);
const fam = F.build(CAT, ['tgif', 'asl']); assert.ok(!fam.some(e => e.ways.some(w => w.net === 'el')), 'no EchoLink way in on an account without EchoLink');
assert.deepEqual(F.dial('27584', ['tgif', 'bm']), [], 'a DMR talkgroup number is never offered as a free dial');
assert.deepEqual(F.dial('27584', ALL).map(e => e.id), ['asl:27584', 'el:27584', 'ysf:27584']); assert.deepEqual(F.dial('0', ALL), []); assert.deepEqual(F.dial('12a4', ALL), []);

/* ---- merging: the two certain pairs and nothing else ---- */
assert.deepEqual(L.filter(e => e.ways.length > 1).map(e => e.ways.map(w => w.net + ':' + w.tg).join('+')).sort(), ['asl:27584+el:1396', 'asl:543260+el:592473']);
assert.equal(L.length, new Set(want).size - 2);
assert.equal(F.build(CAT, ['el']).find(e => e.id === 'el:1396').ways.length, 1, 'half a pair stays one way in');

/* ---- searching: name, city, callsign, frequency, number, network ---- */
assert.equal(ids('bend')[0], 'asl:48369'); assert.equal(ids('w7jvo')[0], 'asl:48369'); assert.equal(ids('146.94')[0], 'asl:48369');
assert.equal(ids('145.410')[0], 'asl:27584', 'a trailing zero does not matter'); assert.ok(ids('147.04').includes('asl:551583') && ids('147.04').includes('asl:551580'));
assert.equal(ids('3141')[0], 'pnw:3141', 'the exact number first'); assert.equal(ids('1396')[0], 'asl:27584', 'found by its EchoLink number too'); assert.equal(ids('7033611')[0], 'holden:33611');
assert.equal(ids('georgia')[0], 'bm:3113'); assert.deepEqual(ids('brandmeister').filter(k => !k.startsWith('bm:')), ['pnw:31771'], 'the network name finds the network (and the one row with it in its name)'); assert.ok(ids('brandmeister').length > 50); assert.ok(ids('n7lf').length >= 6);
assert.ok(!ids('or').includes('tgif:110'), '"or" does not match the middle of "North"'); assert.deepEqual(ids('zzzz'), []); assert.deepEqual(ids('   '), []);
assert.equal(ids('portland').indexOf('asl:551580') < ids('portland').indexOf('el:5464'), true, 'often-offline repeaters come later');
assert.equal(ids('parrot', { fav: e => e.id === 'asl:2002' })[0], 'asl:2002', 'a favourite comes first');

/* ---- East Coast: EchoLink first, the AllStar way last and marked, even as a favourite ---- */
for (const q of ['east coast', 'east coast reflector', 'ecr']) for (const fav of [() => false, e => e.id === 'asl:27339']) { const r = ids(q, { fav }); assert.equal(r[0], 'el:927382', q); assert.equal(r[r.length - 1], 'asl:27339', q); }
assert.ok(F.down(get('asl:27339')) && F.down(get('asl:2560')) && !F.down(get('el:927382')) && !F.down(get('asl:27584')));
assert.ok(!F.down(get('asl:27339'), { 'asl:27339': 1 }), 'the mark goes once it has been seen linking'); assert.equal(ids('win')[0], 'asl:2560');
assert.ok(get(F.DOWN['asl:27339']), 'the other way in is a real row');

/* ---- browse tiles ---- */
assert.ok(F.group(L, 'home').some(e => e.id === 'asl:48369') && F.group(L, 'home').every(F.isRf)); assert.deepEqual(F.groups(F.build(CAT, ['bm'])).map(g => g.key), ['or', 'test'], 'empty tiles are not shown');
assert.ok(F.group(L, 'test').every(e => e.kind === 'test')); const hub = F.group(L, 'hub'); assert.deepEqual(hub.slice(-2).map(e => e.id).sort(), ['asl:2560', 'asl:27339']);

/* ---- the big AllStar list + EchoLink rows ---- */
const dir = A.parse(read('dmrptt/asldir.txt')), hr = F.fromAsl(dir.find(r => r.node === 27583)); assert.equal(hr.id, 'asl:27583'); assert.ok(F.isRf(hr) && /145\.15/.test(hr.name) && /N7LF/.test(hr.name));
assert.ok(A.load && A.mine[697840]); assert.equal(F.fromEl({ call: 'W7ABC-R', node: 5 }).kind, 'rep'); assert.equal(F.fromEl({ call: '*X*', node: 5 }).kind, 'conf');

/* ---- one tune per tap: the page's own functions with a fake socket ---- */
function fn(name) { const i = WEB.indexOf('\nfunction ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = WEB.indexOf('{', i);
  for (let k = j; ; k++) { if (WEB[k] === '{') d++; else if (WEB[k] === '}' && !--d) return WEB.slice(i + 1, k + 1); } }
assert.ok(WEB.includes("applyNet(m.net,m.tg,m.net_up); runPendingListen(); kaGoRun(); chanGoRun(); }"), "the 'net' answer runs applyNet, then chanGoRun");
function world(o) { o = Object.assign({ net: 'holden', tg: 33611, nets: ALL, last: {}, arm: -1 }, o);
  return new Function('o', 'HoldenFind', `
    var sent=[], log=function(){}, toasts=[], toast=function(t){toasts.push(t)}, store=o.last, localStorage={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=v},removeItem:k=>{delete store[k]}};
    var ptt=false, micWait=false, curNet=o.net, curTG=o.tg, myNets=o.nets, netUp=true, linkStale=false, linkFor='', linkAuto='', LINKNET={el:1,ysf:1,asl:1}, pcMode=false, picker=0, assigned=null;
    var ws={readyState:1,send:s=>sent.push(JSON.parse(s))}, quickArm=o.arm, chanGoS=null, chanGoTO=null, setTimeout=()=>0, clearTimeout=()=>{};
    var el={hidden:true,focus(){},isConnected:true}, $=()=>el, openPicker=()=>{picker++}, showBmLocked=()=>{}, netLabel=n=>n, paintLink=()=>{}, renderPtt=()=>{}, nameNote=()=>{}, closeFind=()=>{FD.sheet=null}, showTab=()=>{}, tapShield=()=>{}, quickAssign=c=>{assigned=c;quickArm=-1};
    var FD={sheet:null,sheetAt:0};
    ${['keyedRefuse', 'doTune', 'setNet', 'linkAutoMaybe', 'netOpen', 'chanGo', 'chanGoRun', 'findConnect'].map(fn).join('\n')}
    return { sent, toasts, sheet(ways,age){ FD.sheet={e:{name:'x'},ways}; FD.sheetAt=Date.now()-(age===undefined?1000:age); }, tap:findConnect,
      net(n,tg){ if(n!==curNet)linkAuto=''; curNet=n; curTG=tg; netUp=false; linkAutoMaybe(); chanGoRun(); },   // what applyNet + the 'net' handler do, in that order
      set(k,v){ if(k==='ptt')ptt=v; if(k==='micWait')micWait=v; if(k==='stale'){netUp=!v;linkStale=v;} if(k==='ws')ws.readyState=v; }, get picker(){return picker}, get assigned(){return assigned} };`)(o, F); }
const cmds = w => w.sent.map(m => m.cmd + ':' + (m.tg ?? m.net)), bend = [{ net: 'asl', tg: 48369 }];
let w = world(); w.sheet(bend); w.tap(0); w.tap(0); w.tap(0); assert.deepEqual(cmds(w), ['setnet:asl'], 'no tune before the network answers');
w.net('asl', 0); assert.deepEqual(cmds(w), ['setnet:asl', 'tune:48369']); w.net('asl', 48369); assert.equal(w.sent.length, 2, 'a repeated answer adds nothing');
w = world({ last: { dmrptt_last_asl: '47178' } }); w.sheet(bend); w.tap(0); w.net('asl', 0); assert.deepEqual(cmds(w), ['setnet:asl', 'tune:48369'], 'the remembered node is not relinked on the way'); assert.equal(w.picker, 0);
w = world({ last: { dmrptt_last_asl: '47178' } }); w.net('asl', 0); assert.deepEqual(cmds(w), ['tune:47178'], 'a plain network change still relinks the last node, as before');
w = world(); w.sheet([{ net: 'bm', tg: 3113 }]); w.tap(0); w.net('bm', 3100); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:3113'], 'BrandMeister: one tune');
w = world({ net: 'asl', tg: 47178 }); w.sheet(bend); w.tap(0); w.tap(0); assert.deepEqual(cmds(w), ['tune:48369'], 'same network: one tune');
w = world({ net: 'asl', tg: 48369 }); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'already there: nothing sent');
w = world({ net: 'asl', tg: 48369 }); w.set('stale', true); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), ['tune:48369'], 'a node that did not answer: one more try');
w = world(); w.sheet(bend, 50); w.tap(0); assert.deepEqual(cmds(w), [], 'the second half of a double tap on the row does not connect');
for (const k of ['ptt', 'micWait']) { w = world(); w.set(k, true); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'refused while keyed'); assert.match(w.toasts[0], /Let go of talk/); }
w = world(); w.set('ws', 3); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'not connected: nothing sent');
w = world({ nets: ['tgif'], net: 'tgif' }); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'a network the account lacks is refused');
w = world({ arm: 1 }); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'choosing a quick button does not tune'); assert.deepEqual(w.assigned, { net: 'asl', tg: 48369 });

/* the Find code itself: one chanGo, no direct tune, network change or key-up anywhere */
const blk = WEB.slice(WEB.indexOf('/* ==== FIND-BEGIN'), WEB.indexOf('/* ==== FIND-END')).replace(/\/\*[\s\S]*?\*\//g, '');
assert.equal(blk.split('chanGo(').length - 1, 1); assert.ok(!/\b(doTune|setNet|txOn|startPress)\s*\(/.test(blk)); assert.deepEqual(blk.match(/cmd:'\w+'/g), ["cmd:'eldir'"]); assert.ok(!/innerHTML/.test(blk), 'outside text goes in as text only');

/* ---- iPhone short-screen check ---- */
const iosShort = new Function(fn('iosShort') + '\nreturn iosShort;')();
assert.ok(iosShort(874, 402, 812, 62)); assert.ok(iosShort(852, 393, 793, 59)); assert.ok(!iosShort(874, 402, 874, 62), 'full height'); assert.ok(!iosShort(874, 402, 812, 0), 'an opaque status bar is not the fault');
assert.ok(!iosShort(874, 874, 402, 62), 'sideways'); assert.ok(!iosShort(667, 375, 647, 0));
assert.equal(WEB.split('env(safe-area-inset-bottom').length - 1, 1, 'the bottom inset is read in one place (--sab)');
assert.ok(WEB.includes('find.js?v=hd2.24') && WEB.includes('asldir.js?v=hd2.24'));
console.log('find: all checks passed (' + L.length + ' rows from ' + want.length + ' channels)');
