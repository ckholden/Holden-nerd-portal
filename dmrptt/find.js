/* find.js (hd2.24, 2026-12-23): the search behind the Find screen. Names, merging and ranking only.
   It never tunes, links or transmits, and it draws nothing: index.html shows the rows and decides what a tap does.
   Everything is built from the page's own CATALOGS each time, so there is no second channel list here to go stale. */
(function (root) {
  'use strict';
  var NETS = { asl: 'AllStar', el: 'EchoLink', ysf: 'YSF', tgif: 'TGIF', bm: 'BrandMeister', pnw: 'PNWDigital', bctrbo: 'BC-TRBO', holden: 'HOLDEN' };
  var KIND = { rep: 'Repeater', link: 'Radio link', hub: 'Hub', conf: 'Conference room', room: 'YSF room', tg: 'Talkgroup', test: 'Echo test', node: 'Node' };
  /* The same repeater on two networks. Only pairs we are certain of; the first one listed is the one offered first. */
  var TWIN = [['asl:27584', 'el:1396'], ['asl:543260', 'el:592473']];
  /* Does not answer OUR server (checked 2026-12-23; it answers from elsewhere). The value is the same room by another way in,
     '' = none known. Remove a line when it links again. The page also stops showing the mark once it sees it link. */
  var DOWN = { 'asl:27339': 'el:927382', 'asl:2560': '' };
  /* Extra words people type that are not in the catalog row. */
  var ALIAS = { 'tgif:9050': 'east coast reflector ecr', 'el:927382': 'ecr', 'asl:27339': 'ecr', 'tgif:33611': 'holden2 family', 'holden:33611': 'holden1 holden dmr family' };
  var CALL = '[A-Z]{1,2}\\d[A-Z]{1,3}(?:-[LR])?(?:\\/[A-Z]{3,5})?';

  /* "K7RPT 147.04 Grizzly Mtn, Prineville (repeater, often offline)" -> {name:'Grizzly Mtn 147.04 · K7RPT', detail:'Prineville', kind:'rep', off:true} */
  function parse(net, label) {
    var s = String(label).split(' · ')[0].replace(/\u2B50\uFE0F?/g, ' ').replace(/\s+/g, ' ').trim(), kind = '', note = '', detail = '', m, i;
    m = /\s*\((repeater|link|hub|conference|echo test|audio test)\b[,;]?\s*([^()]*)\)$/i.exec(s);
    if (m) { kind = { repeater: 'rep', link: 'link', hub: 'hub', conference: 'conf' }[m[1].toLowerCase()] || 'test'; note = m[2].trim(); s = s.slice(0, m.index); }
    if (/\bparrot\b|\becho ?test\b|\baudio test\b/i.test(label)) kind = 'test';
    if (!kind) kind = net === 'ysf' ? 'room' : net === 'asl' || net === 'el' ? 'node' : 'tg';
    var off = /often offline/i.test(note), air = /\bon the air\b/i.test(note); note = note.replace(/,?\s*often offline/i, '').replace(/^on the air$/i, '').trim();
    if (kind !== 'tg' && (i = s.search(/[:;,] /)) > 0 && !/\([^)]*$/.test(s.slice(0, i))) { detail = s.slice(i + 2); s = s.slice(0, i); }
    if (kind === 'rep' || kind === 'link') {
      if ((m = new RegExp('^(' + CALL + ') (\\d{2,3}\\.\\d{2,3}) (.+)$').exec(s))) s = m[3] + ' ' + m[2] + ' · ' + m[1];
      else if ((m = new RegExp('^(' + CALL + ') ([A-Z].+)$').exec(s))) s = m[2] + ' · ' + m[1];
    }
    if (note) detail = detail ? detail + ' (' + note + ')' : note;
    var p = { name: s, detail: detail, kind: kind, off: off }; if (air) p.air = true; return p;   // air: our own list says this hub is tied to repeaters
  }
  /* Is this row in Oregon? The rows rarely say so, but people type "Bend, Oregon". Our repeater and link rows are all Oregon
     ones unless the row names another state; a hub counts when its heading says Oregon. Talkgroups say it in their name. */
  function inOregon(net, p, label, head) { return (net === 'asl' || net === 'el' || net === 'ysf') && !/\b(washington|idaho|california|nevada|montana)\b/i.test(label) && !/\b(WA|ID|CA|NV|MT)\b/.test(label) &&
    (p.kind === 'rep' || p.kind === 'link' || !!p.air || /\boregon\b/i.test(head || '')); }
  function id(net, tg) { return net + ':' + Number(tg); }
  function hay(e, extra) {
    return (' ' + [e.name, e.detail, KIND[e.kind], e.kind === 'link' ? 'link' : '', extra].concat(e.ways.map(function (w) {
      return NETS[w.net] + ' ' + w.net + ' ' + w.tg + (w.net === 'ysf' ? ' reflector ' : ' ') + (ALIAS[id(w.net, w.tg)] || ''); })).join(' ') + ' ').toLowerCase();
  }
  function entry(net, tg, label, head) {
    var p = parse(net, label), e = { id: id(net, tg), ways: [{ net: net, tg: Number(tg) }], name: p.name, detail: p.detail, kind: p.kind, off: p.off };
    if (p.air) e.air = true;
    e.hay = hay(e, String(label).split(' · ').slice(1).join(' ') + (inOregon(net, p, String(label), head) ? ' oregon or' : '')); return e;
  }
  /* Every channel of the networks this account has. nets = the account's own list; a network not in it is never built. */
  function build(catalogs, nets) {
    var out = [], by = {};
    nets.forEach(function (net) { var head = ''; (catalogs[net] || []).forEach(function (r) {
      var tg = r[1]; if (tg === '#') head = r[0]; if (tg === '#' || !(tg > 0) || tg === 4000 || by[id(net, tg)]) return;   // headings, Disconnect, Leave TG
      out.push(by[id(net, tg)] = entry(net, tg, r[0], head)); }); });
    TWIN.forEach(function (t) { var a = by[t[0]], b = by[t[1]]; if (!a || !b) return;
      a.ways = a.ways.concat(b.ways); a.off = a.off && b.off; a.hay += b.hay; out.splice(out.indexOf(b), 1); });
    return out;
  }
  function has(e, k) { return e.ways.some(function (w) { return id(w.net, w.tg) === k; }); }

  /* ---- browse groups: worked out from the rows, so a new catalog row lands in the right tile by itself ---- */
  var GROUPS = [
    { key: 'home', name: 'Repeaters near home', sub: 'Bend, Redmond, Prineville, Madras', re: /\b(bend|redmond|prineville|madras|long butte|deschutes|grizzly)\b/, kinds: ['rep', 'link'] },
    { key: 'pdx', name: 'Portland and the Gorge', sub: 'Corbett, Hood River, The Dalles', re: /\b(portland|gorge|corbett|hood river|the dalles|pine hollow|forest grove|hillsboro|newberg|mt hood|clackamas)\b/, kinds: ['rep', 'link'] },
    { key: 'fam', name: 'Family', sub: 'Our own channels', test: function (e) { return e.kind !== 'test' && (e.ways[0].net === 'holden' || has(e, 'tgif:33611')); } },
    { key: 'or', name: 'Oregon talkgroups', sub: 'Statewide and regional', re: /\b(oregon|or|klamath|jefferson state|arrg|local 1|metro 2|i-5|i-84)\b/, kinds: ['tg'] },
    { key: 'hub', name: 'Hubs and groups', sub: 'Big linked rooms', kinds: ['hub', 'conf', 'room'] },
    { key: 'test', name: 'Test my audio', sub: 'Echo tests. Hear yourself back', kinds: ['test'] }];
  function inGroup(e, g) { return g.test ? g.test(e) : g.kinds.indexOf(e.kind) >= 0 && (!g.re || g.re.test(e.name.toLowerCase() + ' ' + e.detail.toLowerCase())); }
  function group(list, key, ok) { var g = GROUPS.filter(function (x) { return x.key === key; })[0];
    if (!g) return []; list = list.filter(function (e) { return inGroup(e, g); });
    if (g.re) list = list.filter(function (e) { return g.re.test(e.name.toLowerCase()); }).concat(list.filter(function (e) { return !g.re.test(e.name.toLowerCase()); }));   // the place in the name first
    return order(list, ok); }
  function groups(list) { return GROUPS.filter(function (g) { return list.some(function (e) { return inGroup(e, g); }); }); }   // an empty tile is not shown
  function down(e, ok) { return e.ways.every(function (w) { var k = id(w.net, w.tg); return DOWN.hasOwnProperty(k) && !(ok && ok[k]); }); }
  function order(list, ok) { return list.map(function (e, i) { return { e: e, i: i, s: (down(e, ok) ? 2 : 0) + (e.off ? 1 : 0) }; })
    .sort(function (a, b) { return a.s - b.s || a.i - b.i; }).map(function (x) { return x.e; }); }

  /* ---- search ---- */
  /* What was typed -> what to look for. The app itself writes "TG 91" and "Node 27339", so those work here too: "tg" and
     "node" only say which networks to look on (nets) and are not looked for in the text. "bend repeaters" = "bend repeater".
     dir = the words for the big AllStar list, which writes the state either way and seldom writes "repeater" (or / rep). */
  var DMR = ['holden', 'tgif', 'bm', 'pnw', 'bctrbo'], HINT = { tg: DMR, talkgroup: DMR, node: ['asl', 'el'] };
  var ONE = { tgs: 'tg', talkgroups: 'talkgroup', nodes: 'node', repeaters: 'repeater', hubs: 'hub', reflectors: 'reflector', rooms: 'room', links: 'link' };
  function isOr(w) { return w === 'or' || w === 'oregon'; }
  function ask(q) { var a = { words: [], nets: null, dir: '', or: false, rep: false }, core;
    String(q || '').toLowerCase().replace(/\b(tg|talkgroup|node)#?(?=\d+(?![\da-z]))/g, '$1 ').split(/[\s,]+/).forEach(function (w) {
      w = w.replace(/^[^a-z0-9*]+|[^a-z0-9*]+$/g, ''); w = ONE.hasOwnProperty(w) ? ONE[w] : w.replace(/^(\d{2,3}\.\d\d)0+$/, '$1');     // 145.410 = 145.41
      if (HINT.hasOwnProperty(w)) a.nets = HINT[w]; else if (w && w !== 'mhz') a.words.push(w); });
    core = a.words.filter(function (w) { return !isOr(w) && w !== 'repeater'; });
    if (core.length) { a.or = a.words.some(isOr); a.rep = a.words.indexOf('repeater') >= 0; }
    else { core = a.words.filter(isOr).slice(0, 1); a.rep = core.length > 0 && a.words.indexOf('repeater') >= 0; if (!core.length) core = a.words; }
    a.dir = core.join(' '); return a; }
  /* 3 = a whole word, 2 = the start of a word, 1 = inside a word (3+ letters only, so "or" is not "north"), 0 = no */
  function hit(text, w) { var best = 0, i = -1;
    while ((i = text.indexOf(w, i + 1)) >= 0) {
      var a = i && /[a-z0-9]/.test(text[i - 1]), z = /[a-z0-9]/.test(text[i + w.length] || '');
      best = Math.max(best, !a ? (z ? 2 : 3) : w.length >= 3 ? 1 : 0); }
    return best; }
  function score(e, ws, opt) {
    var s = 0, name = ' ' + e.name.toLowerCase() + ' ', i, h;
    for (i = 0; i < ws.length; i++) { h = hit(e.hay, ws[i]); if (isOr(ws[i])) h = Math.max(h, hit(e.hay, 'oregon'), hit(e.hay, 'or') === 3 ? 3 : 0);   // "OR ARES" is Oregon too
      if (!h) return -1; s += h * 10;
      if (hit(name, ws[i])) s += 6;
      if (/^\d+$/.test(ws[i]) && e.ways.some(function (w) { return String(w.tg) === ws[i]; })) s += 20; }
    s = s / (ws.length || 1);
    if (down(e, opt.ok)) s -= 8; else if (opt.fav && opt.fav(e)) s += 8;
    if (inGroup(e, GROUPS[0])) s += 3;
    if (e.kind === 'rep') s += 1;
    if (e.off) s -= 7;
    return s + 1000;
  }
  function keep(e, f) { return !f || f === 'all' || (f === 'rep' ? e.kind === 'rep' || e.kind === 'link' || !!e.rf : f === 'tg' ? e.kind === 'tg' : ['hub', 'conf', 'room', 'test', 'node'].indexOf(e.kind) >= 0 && !e.rf); }
  function search(list, q, opt) { var a = ask(q), ws = a.words; opt = opt || {}; if (!ws.length && !a.nets) return [];
    return list.filter(function (e) { return !a.nets || e.ways.some(function (w) { return a.nets.indexOf(w.net) >= 0; }); }).map(function (e, i) { return { e: e, i: i, s: score(e, ws, opt) }; }).filter(function (x) { return x.s >= 0; })
      .sort(function (a, b) { return b.s - a.s || a.i - b.i; }).map(function (x) { return x.e; }); }

  /* ---- rows that come from a directory, not from our own list ---- */
  function fromAsl(r) { var f = /\d{2,3}\.\d+/.exec(r.desc || ''), d = String(r.desc || '').trim();
    return { id: id('asl', r.node), ways: [{ net: 'asl', tg: r.node }], kind: 'node', rf: !!f, dir: true, off: false, detail: f && r.city ? '' : r.city || '',
      name: f ? (r.city ? r.city + ' ' : '') + f[0] + ' · ' + r.call : r.call + (d ? ' ' + d : ''), hay: '' }; }
  function fromEl(r) { var c = String(r.call || ''), k = /-R$/i.test(c) ? 'rep' : /-L$/i.test(c) ? 'link' : /^\*/.test(c) ? 'conf' : 'node';
    return { id: id('el', r.node), ways: [{ net: 'el', tg: Number(r.node) }], kind: k, dir: true, off: false, detail: String(r.desc || ''), name: c, hay: '' }; }
  /* A bare number that is not in our lists: only the networks that link by number (never a DMR talkgroup). */
  var NAMED = { allstar: 'asl', asl: 'asl', echolink: 'el', el: 'el', ysf: 'ysf', reflector: 'ysf' };
  function dial(q, nets) { var a = ask(q), only = a.nets; a.words = a.words.filter(function (w) { if (!NAMED.hasOwnProperty(w)) return true; only = [NAMED[w]]; return false; });   // "node 41234", "echolink 41234"
    if (only) nets = nets.filter(function (n) { return only.indexOf(n) >= 0; }); q = a.words.length === 1 ? a.words[0] : ''; if (!/^\d{1,7}$/.test(q) || !(+q > 0)) return [];
    return [['asl', 4, 7, 'AllStar node '], ['el', 1, 6, 'EchoLink node '], ['ysf', 5, 5, 'YSF reflector ']].filter(function (x) {
      return nets.indexOf(x[0]) >= 0 && q.length >= x[1] && q.length <= x[2]; }).map(function (x) {
      return { id: id(x[0], q), ways: [{ net: x[0], tg: +q }], kind: 'node', dir: true, dial: true, off: false, detail: '', name: x[3] + (+q), hay: '' }; }); }

  /* ---- words ---- */
  function wayText(w) { return NETS[w.net] + ' ' + w.tg; }
  function typeText(e) { return e.dial ? 'Not in our list' : e.rf ? 'Radio node' : KIND[e.kind]; }
  function isRf(e) { return e.kind === 'rep' || e.kind === 'link' || !!e.rf; }
  /* [bold part, the rest]: who hears you */
  function who(e) {
    if (e.dial) return ['Not in our list.', 'If it is a repeater, it transmits when you talk.'];
    if (e.kind === 'rep') return ['Goes out on the air.', 'When you talk, this repeater transmits, and so does anything linked to it.'];
    if (isRf(e)) return ['Goes out on the air.', 'It is listed with a radio, so it likely transmits when you talk. So does anything linked to it.'];
    if (e.air) return ['Goes out on the air.', 'This hub is linked to repeaters, and they transmit when you talk.'];
    if (has(e, 'asl:55553')) return ['A shared test node.', 'It plays you back and says if your level is right. Anyone else connected to it can hear you too.'];
    if (e.kind === 'test') return ['Only you.', 'It records you and plays it back.'];
    if (e.kind === 'tg') return ['A talkgroup.', 'Radios and hotspots listening to it hear you.'];
    if (e.kind === 'node') return ['Could be a radio or a room.', 'Everyone connected to it hears you, and it may go out on the air.'];
    return ['A linked room.', 'Everyone connected to it hears you, and some of them may be repeaters.'];
  }
  root.HoldenFind = { NETS: NETS, DOWN: DOWN, id: id, parse: parse, entry: entry, build: build, has: has, groups: groups, group: group, order: order, down: down,
    ask: ask, search: search, keep: keep, fromAsl: fromAsl, fromEl: fromEl, dial: dial, wayText: wayText, typeText: typeText, isRf: isRf, who: who };
})(typeof window !== 'undefined' ? window : globalThis);
