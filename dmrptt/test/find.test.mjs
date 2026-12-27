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

/* ---- typed the way the app itself writes it ---- */
for (const q of ['TG 91', 'tg91', 'TG91', 'talkgroup 91', 'tg #91', '91']) assert.equal(ids(q)[0], 'bm:91', q);
assert.equal(ids('TG 3100')[0], 'bm:3100'); assert.equal(ids('node 27339')[0], 'asl:27339'); assert.equal(ids('Node27584')[0], 'asl:27584'); assert.equal(ids('reflector 44444')[0], 'ysf:44444');
assert.ok(ids('tg 9990').length && ids('tg 9990').every(k => !/^(asl|el|ysf):/.test(k)), '"TG" keeps to talkgroup networks'); assert.ok(ids('node 9999').every(k => /^(asl|el):/.test(k)));
assert.deepEqual(ids('repeaters'), ids('repeater')); assert.ok(ids('repeaters').length > 20); assert.equal(ids('bend repeaters')[0], 'asl:48369'); assert.ok(ids('talkgroups').length > 100); assert.ok(ids('hubs').includes('asl:2554')); assert.ok(ids('tgif').every(k => /^tgif:/.test(k)));
assert.deepEqual(F.dial('node 41234', ALL).map(e => e.id), ['asl:41234', 'el:41234']); assert.deepEqual(F.dial('echolink 41234', ALL).map(e => e.id), ['el:41234']); assert.deepEqual(F.dial('tg 41234', ALL), [], 'never a free dial for a talkgroup'); assert.deepEqual(F.dial('41234 41235', ALL), []);

/* ---- the state: our rows seldom say Oregon, people do ---- */
for (const q of ['Bend, Oregon', 'bend or', 'bend, or', 'Bend OR']) assert.equal(ids(q)[0], 'asl:48369', q);
assert.ok(ids('portland oregon').includes('asl:551580')); assert.ok(ids('salem oregon').includes('asl:543260')); assert.ok(ids('redmond or').includes('asl:502171')); assert.ok(ids('medford oregon').includes('asl:472921'));
for (const q of ['oregon', 'or']) for (const k of ['tgif:209', 'tgif:3200', 'tgif:3151', 'pnw:3141', 'asl:48369']) assert.ok(ids(q).includes(k), q + ' finds ' + k);
assert.ok(F.search(L, 'oregon').filter(e => F.keep(e, 'rep')).length > 20); for (const k of ['asl:2560', 'asl:41522', 'asl:27339', 'ysf:40448', 'tgif:509', 'el:41691']) assert.ok(!ids('oregon').includes(k), k + ' is not in Oregon');
assert.deepEqual(F.ask('Bend, OR repeaters'), { words: ['bend', 'or', 'repeater'], nets: null, dir: 'bend', or: true, rep: true }); assert.equal(F.ask('node 27339').dir, '27339'); assert.equal(F.ask('oregon').dir, 'oregon'); assert.equal(F.ask('repeaters').dir, 'repeater');

/* ---- a hub our list says is tied to repeaters says so ---- */
assert.equal(get('asl:2554').kind, 'hub'); assert.ok(get('asl:2554').air); assert.match(F.who(get('asl:2554')).join(' '), /^Goes out on the air\..*they transmit when you talk/); assert.match(F.who(get('asl:2295'))[0], /linked room/); assert.ok(!F.keep(get('asl:2554'), 'rep') && F.keep(get('asl:2554'), 'oth'));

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
assert.ok(WEB.includes("netAnswer(m.net); applyNet(m.net,m.tg,m.net_up); runPendingListen(); kaGoRun(); chanGoRun(); }"), "the 'net' answer ends the wait, runs applyNet, then chanGoRun");
assert.ok(WEB.includes("if(m.ev==='hello'){ netAnswer();") && WEB.includes("setBridge(m.net_up!==false); chanGoCut();") && WEB.includes("m.ev==='neterror'){ netAnswer(m.net);") && WEB.includes('netOpened(); requestWake();'));
function world(o) { o = Object.assign({ net: 'holden', tg: 33611, nets: ALL, last: {}, arm: -1 }, o);
  return new Function('o', 'HoldenFind', `
    var ownBack = null, ownAt = 0, ownStop = function () {}, ownCh = { has: function () { return false; }, marked: function () { return false; }, hidden: function () { return false; }, show: function (n, l) { return l; } };   // hd2.38: no own channels here (ownch-browser.test.mjs has them)
    var sent=[], log=function(){}, toasts=[], toast=function(t){toasts.push(t)}, store=o.last, localStorage={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=v},removeItem:k=>{delete store[k]}};
    var addChat=(a,t)=>toasts.push(t), CATALOGS={}, ptt=false, micWait=false, curNet=o.net, curTG=o.tg, myNets=o.nets, netUp=true, linkStale=false, linkFor='', linkAuto='', aslOn=0, lostAt=0, LINKNET={el:1,ysf:1,asl:1}, pcMode=false, picker=0, assigned=null;
    var netPend=null, tuneAsk={tg:-1,t:0}, startTuneAt=0, pendingListen=null, kaGo=null, redrawn=0, findPaint=()=>{}, findSheet=()=>{redrawn++}, tgName=(n,t)=>n+' '+t, window={};
    var ws={readyState:1,send:s=>sent.push(JSON.parse(s))}, quickArm=o.arm, chanGoS=null, chanGoTO=null, setTimeout=()=>0, clearTimeout=()=>{};
    var el={hidden:true,focus(){},isConnected:true}, $=()=>el, openPicker=()=>{picker++}, showBmLocked=()=>{}, netLabel=n=>n, paintLink=()=>{}, renderPtt=()=>{}, nameNote=()=>{}, closeFind=()=>{FD.sheet=null}, showTab=()=>{}, tapShield=()=>{}, quickAssign=c=>{assigned=c;quickArm=-1};
    var FD={sheet:null,sheetAt:0};
    ${['netWait', 'netHold', 'netAnswer', 'netOpened', 'findHere', 'chanGoCut', 'stepFav', 'tgChoose', 'quickAssignMaybe', 'pickerTuned', 'chatTuneTo', 'keyedRefuse', 'doTune', 'setNet', 'linkAutoMaybe', 'netOpen', 'chanGo', 'chanGoRun', 'findConnect'].map(fn).join('\n')}
    return { sent, toasts, sheet(ways,age){ ways.forEach(w=>{w.here=findHere(w)}); FD.sheet={e:{name:'x'},ways}; FD.sheetAt=Date.now()-(age===undefined?1000:age); }, tap:findConnect,
      net(n,tg){ netAnswer(n); if(n!==curNet)linkAuto=''; curNet=n; curTG=tg; netUp=false; linkAutoMaybe(); chanGoRun(); },   // what applyNet + the 'net' handler do, in that order
      chanGo, setNet, doTune, tgChoose, chatTuneTo, late(){ netPend.t-=15001; }, moved(tg){ curTG=tg; }, linked(up){ netUp=up; }, neterror(n){ netAnswer(n); },
      reopen(n,tg){ ws.readyState=1; netOpened(); const at=sent.length; netAnswer(); if(n!==curNet)linkAuto=''; curNet=n; curTG=tg; netUp=false; linkAutoMaybe(); chanGoCut(); return at; }, get redrawn(){return redrawn},
      set(k,v){ if(k==='ptt')ptt=v; if(k==='micWait')micWait=v; if(k==='stale'){netUp=!v;linkStale=v;} if(k==='ws')ws.readyState=v; if(k==='was'){ aslOn=v[0]; lostAt=Date.now()-v[1]; } }, get picker(){return picker}, get assigned(){return assigned} };`)(o, F); }
const cmds = w => w.sent.map(m => m.cmd + ':' + (m.tg ?? m.net)), bend = [{ net: 'asl', tg: 48369 }];
let w = world(); w.sheet(bend); w.tap(0); w.tap(0); w.tap(0); assert.deepEqual(cmds(w), ['setnet:asl'], 'no tune before the network answers');
w.net('asl', 0); assert.deepEqual(cmds(w), ['setnet:asl', 'tune:48369']); w.net('asl', 48369); assert.equal(w.sent.length, 2, 'a repeated answer adds nothing');
w = world({ last: { dmrptt_last_asl: '47178' } }); w.sheet(bend); w.tap(0); w.net('asl', 0); assert.deepEqual(cmds(w), ['setnet:asl', 'tune:48369'], 'the remembered node is not relinked on the way'); assert.equal(w.picker, 0);
w = world({ last: { dmrptt_last_asl: '47178' } }); w.net('asl', 0); assert.deepEqual(cmds(w), [], 'hd2.29: opening AllStar connects to nothing by itself'); assert.equal(w.picker, 0, 'and opens no list over the Reconnect button');
w = world({ last: { dmrptt_last_ysf: '52' } }); w.net('ysf', 0); assert.deepEqual(cmds(w), ['tune:52'], 'YSF still relinks, as before');
w = world({ net: 'asl', tg: 47178, last: { dmrptt_last_asl: '47178' } }); w.set('was', [47178, 60000]); w.reopen('asl', 0); assert.equal(cmds(w).at(-1), 'tune:47178', 'a dropped connection of one minute goes back to the node');
w = world({ net: 'asl', tg: 47178, last: { dmrptt_last_asl: '47178' } }); w.set('was', [47178, 301000]); w.reopen('asl', 0); assert.deepEqual(cmds(w), [], 'the phone slept for longer: not by itself, and not by the startup tune either');
w = world(); w.sheet([{ net: 'bm', tg: 3113 }]); w.tap(0); w.net('bm', 3100); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:3113'], 'BrandMeister: one tune');
w = world({ net: 'asl', tg: 47178 }); w.sheet(bend); w.tap(0); w.tap(0); assert.deepEqual(cmds(w), ['tune:48369'], 'same network: one tune');
w = world({ net: 'asl', tg: 48369 }); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'already there: nothing sent');
w = world({ net: 'asl', tg: 48369 }); w.set('stale', true); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), ['tune:48369'], 'a node that did not answer: one more try');
w = world(); w.sheet(bend, 50); w.tap(0); assert.deepEqual(cmds(w), [], 'the second half of a double tap on the row does not connect');
for (const k of ['ptt', 'micWait']) { w = world(); w.set(k, true); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'refused while keyed'); assert.match(w.toasts[0], /Let go of talk/); }
w = world(); w.set('ws', 3); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'not connected: nothing sent');
w = world({ nets: ['tgif'], net: 'tgif' }); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'a network the account lacks is refused');
w = world({ arm: 1 }); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'choosing a quick button does not tune'); assert.deepEqual(w.assigned, { net: 'asl', tg: 48369 });

/* ---- a second tap while a network switch still waits for the server's answer. The server has already moved, so a bare tune would land on the NEW network ---- */
w = world({ net: 'tgif' }); w.chanGo('bm', 3113); w.chanGo('tgif', 9990); assert.deepEqual(cmds(w), ['setnet:bm'], 'nothing goes out before the answer'); assert.match(w.toasts.at(-1), /^Still switching to bm\. Wait/);
w.net('bm', 3100); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:3113'], 'then exactly one tune, the one that was tapped first');
w = world(); w.chanGo('asl', 48369); w.chanGo('holden', 33611); w.chanGo('holden', 773786); w.doTune(773786); w.tgChoose(9990); w.setNet('tgif'); w.setNet('holden'); w.chatTuneTo('holden', 9990); w.chatTuneTo('bm', 91); assert.deepEqual(cmds(w), ['setnet:asl'], 'favourites, arrows, lists, network buttons and chat all wait too');
w.net('tgif', 33611); w.doTune(9990); assert.deepEqual(cmds(w), ['setnet:asl'], "another device's switch is not our answer"); w.net('asl', 0); assert.deepEqual(cmds(w), ['setnet:asl', 'tune:48369']);
w = world(); w.setNet('bm'); w.doTune(33611); assert.deepEqual(cmds(w), ['setnet:bm'], 'a network button, then a favourite'); w.net('bm', 3100); w.doTune(91); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:91']);
w = world(); w.setNet('bm'); w.neterror('bm'); w.doTune(9990); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:9990'], 'a refused switch ends the wait');
w = world(); w.setNet('bm'); w.late(); w.doTune(9990); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:9990'], 'no answer in 15 s ends the wait');
w = world(); w.chatTuneTo('bm', 91); assert.deepEqual(cmds(w), ['setnet:bm']); w.net('bm', 3100); assert.deepEqual(cmds(w), ['setnet:bm', 'tune:91'], 'chat: switch, answer, one tune');
w = world(); w.sheet(bend); w.set('stale', false); w.setNet('bm'); w.tap(0); assert.deepEqual(cmds(w), ['setnet:bm']); w.net('bm', 3100); w.tap(0); assert.deepEqual(cmds(w), ['setnet:bm', 'setnet:asl'], 'the sheet stays open, so the tap can be repeated');

/* ---- the connection drops during a switch: say so, tune nothing, and send no startup tune to a network we can't be sure of ---- */
w = world({ last: { dmrptt_last_asl: '47178' } }); w.chanGo('asl', 48369); w.set('ws', 3); w.reopen('asl', 0); assert.deepEqual(cmds(w), ['setnet:asl'], 'no startup tune, no relink'); assert.match(w.toasts.at(-1), /^The connection dropped\. Tap asl 48369 again\./);
w.chanGo('asl', 48369); assert.deepEqual(cmds(w), ['setnet:asl', 'tune:48369'], 'the next tap works');
w = world(); w.set('ws', 3); w.reopen('holden', 33611); assert.deepEqual(w.sent, [{ cmd: 'tune', tg: 33611, startup: true }], 'an ordinary reconnect sends its startup tune as before'); assert.equal(w.toasts.length, 0);

/* ---- the sheet button does what it says ---- */
w = world({ net: 'bm', tg: 3113 }); w.sheet([{ net: 'bm', tg: 3113 }]); w.moved(3100); w.tap(0); assert.deepEqual(cmds(w), [], '"Back to Talk" never tunes'); assert.equal(w.redrawn, 1); assert.match(w.toasts[0], /Your channel just changed/);
w = world({ net: 'asl', tg: 48369 }); w.linked(false); w.sheet(bend); w.tap(0); assert.deepEqual(cmds(w), [], 'still linking: no second tune'); assert.equal(w.redrawn, 0);
assert.ok(WEB.includes("here==='on'?'You’re on it. Back to Talk':here==='link'?'Still linking. Back to Talk':here?'Try again'"));

/* the Find code itself: one chanGo, no direct tune, network change or key-up anywhere */
const blk = WEB.slice(WEB.indexOf('/* ==== FIND-BEGIN'), WEB.indexOf('/* ==== FIND-END')).replace(/\/\*[\s\S]*?\*\//g, '');
assert.equal(blk.split('chanGo(').length - 1, 1); assert.ok(!/\b(doTune|setNet|txOn|startPress)\s*\(/.test(blk)); assert.deepEqual(blk.match(/cmd:'\w+'/g), ["cmd:'eldir'"]); assert.ok(!/innerHTML/.test(blk), 'outside text goes in as text only');

/* ---- iPhone short-screen check ---- */
const iosShort = new Function(fn('iosShort') + '\nreturn iosShort;')();
assert.ok(iosShort(874, 402, 812, 62)); assert.ok(iosShort(852, 393, 793, 59)); assert.ok(!iosShort(874, 402, 874, 62), 'full height'); assert.ok(!iosShort(874, 402, 812, 0), 'an opaque status bar is not the fault');
assert.ok(!iosShort(874, 874, 402, 62), 'sideways'); assert.ok(!iosShort(667, 375, 647, 0));
assert.equal(WEB.split('env(safe-area-inset-bottom').length - 1, 1, 'the bottom inset is read in one place (--sab)');
assert.ok(WEB.includes('find.js?v=hd2.38') && WEB.includes('asldir.js?v=hd2.38'));
console.log('find: all checks passed (' + L.length + ' rows from ' + want.length + ' channels)');
