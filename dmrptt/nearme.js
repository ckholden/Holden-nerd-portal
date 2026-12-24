/* nearme.js (hd2.26, 2026-12-24): "Near me" inside Find. The closest AllStar repeaters, and the keys to press on a RADIO
   to link one to another. This file never tunes, links or transmits, and it never talks to our own server.
   Location: asked for only by a tap, kept in one variable while the screen is open, never sent or saved. The only thing
           sent anywhere is a node number, to AllStarLink's public stats API, through asldir.js and its shared counter:
           Corbett's while the screen is open (at most 6 requests each 2 minutes), and the repeater he opens. The rows
           near him are NOT looked up by themselves: that list of nodes would give away where he is.
   Links:  "linked" and "not linked" need a fresh report that proves it. Everything else is "can't tell".
   List:   neardata.js. Text goes in with textContent only. */
(function (root) {
  'use strict';
  var CORB = 27584, PRA = 47178, BIG = 29332;                  // Corbett, PRA statewide hub, Alaska hub
  var FRESH = 110000, HOLD = 150000, WAIT = 15000, MANY = 40;  // ask again after, stop trusting after, longest wait, "a large hub"
  var MOVED = 120000;                                          // a location older than this is shown with its time
  var D = root.HoldenNearData || { reps: [], towns: [], stretches: [], hubs: {}, groups: [] }, BY = {};
  D.reps.forEach(function (r) { BY[r.n] = r; });
  function ours(n) { return n >= 697840 && n <= 697846; }      // our own nodes: never listed, never offered

  /* ---- distance ---- */
  var RAD = Math.PI / 180, DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  var SAY = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };
  function flat(o, p) {      // miles east (x) and north (y) of o
    return { x: (p.lon - o.lon) * RAD * Math.cos((o.lat + p.lat) / 2 * RAD) * 3958.8, y: (p.lat - o.lat) * RAD * 3958.8 };
  }
  function miles(a, b) { var d = flat(a, b); return Math.sqrt(d.x * d.x + d.y * d.y); }
  function dir(a, b) { var d = flat(a, b); return DIRS[Math.round(((Math.atan2(d.x, d.y) / RAD + 360) % 360) / 45) % 8]; }
  function toRoad(p, pts) {
    var best = Infinity;
    for (var i = 1; i < pts.length; i++) {
      var a = flat(p, { lat: pts[i - 1][1], lon: pts[i - 1][2] }), b = flat(p, { lat: pts[i][1], lon: pts[i][2] });
      var dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / l)) : 0;
      best = Math.min(best, Math.sqrt(Math.pow(a.x + t * dx, 2) + Math.pow(a.y + t * dy, 2)));
    }
    return best;
  }
  /* from = null | {lat, lon} | {pts}. Closest first; the ones with no known place go last. No origin = by name. */
  function rank(reps, from) {
    return reps.map(function (r) {
      var o = { r: r, mi: null, dir: '' };
      if (from && r.lat !== null) { o.mi = from.pts ? toRoad(r, from.pts) : miles(from, r); if (!from.pts && o.mi >= 1) o.dir = dir(from, r); }
      return o;
    }).sort(function (a, b) {
      if (from && (a.mi === null) !== (b.mi === null)) return a.mi === null ? 1 : -1;
      return (from && a.mi !== null ? a.mi - b.mi : 0) || a.r.place.localeCompare(b.r.place) || a.r.n - b.r.n;
    });
  }
  function far(m) { return m < 1 ? 'under 1' : String(Math.round(m)); }
  function farSay(m) { return far(m) + (m < 1.5 ? ' mile' : ' miles'); }

  /* ---- typing ---- */
  function words(q) {
    return String(q || '').toLowerCase().split(/[\s,]+/).map(function (w) { return w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''); })
      .filter(function (w) { return w && !/^(repeaters?|nodes?|near|mhz|or|oregon|the|to)$/.test(w); });
  }
  function match(q) {
    var w = words(q);
    return D.reps.filter(function (r) {
      var h = [r.place, r.site, r.call, r.n].concat(r.f.map(function (f) { return f.mhz; })).join(' ').toLowerCase();
      return w.every(function (x) { return h.indexOf(x) >= 0; });
    });
  }
  function townFrom(t) { return { name: t[0], lat: t[1], lon: t[2] }; }
  function roadFrom(s) { return { name: s.name, pts: s.pts }; }
  function places(q) {      // towns and roads that fit what was typed
    var w = words(q), t = w.join(' ');
    if (t.length < 3 || !/[a-z]/.test(t)) return [];
    return D.towns.filter(function (x) { return words(x[0]).join(' ').indexOf(t) === 0; }).map(townFrom)
      .concat(D.stretches.filter(function (s) { var h = s.name.toLowerCase(); return w.every(function (x) { return h.indexOf(x) >= 0; }); }).map(roadFrom)).slice(0, 6);
  }
  function typedNode(s) { s = String(s || '').trim(); return /^[1-9]\d{3,6}$/.test(s) && +s >= 2000 ? +s : 0; }   // under 2000 = private nodes

  /* ---- words for the frequency ---- */
  function facts(f) {
    return [f.off === '+' ? '+ offset' : f.off === '-' ? '\u2212 offset' : 'offset not confirmed',
      f.tone === 'none' ? 'no tone' : !f.tone ? 'tone not confirmed' : /^DCS/.test(f.tone) ? f.tone : 'tone ' + f.tone];
  }
  function mark(f) {
    var N = { f: 'frequency', o: 'offset', t: 'tone' }, name = function (c) { return N[c]; };
    var good = ['f', 'o', 't'].filter(function (c) { return f.ok.indexOf(c) >= 0; }), s;
    if (f.dis) return { c: 'warn', t: 'Check this: other sources list a different ' + f.dis.split('').map(name).join(' and ') };
    if (good.length === 3) return { c: 'ok', t: 'Confirmed' };
    if (!good.length) return { c: '', t: 'Owner\u2019s listing only' };
    s = good.map(name).join(' and ') + ' confirmed';
    return { c: 'ok', t: s.charAt(0).toUpperCase() + s.slice(1) };
  }
  function title(r) { return r.place + ' ' + r.f[0].mhz; }

  /* ---- links. A look at a node = {ok, all, near, ears, n, partial, open, deep}: every public node it reaches, its own direct
     links, the one-way ones, how many others that is, "there may be more", "not proof that a node is absent", and "we
     followed its links as far as we are allowed to". Numbers under 2000 are private and used again on many systems, so the
     same one on two sides is not the same node; and asldir.js never follows our own nodes. Both leave a gap: partial. ---- */
  function look(r, first) {
    var o = { ok: !!r.ok, all: {}, near: first ? first.near : {}, ears: {}, partial: !!(r.partial || r.mine), n: 0 };
    (r.links || []).forEach(function (l) {
      if (ours(l.node)) { o.partial = true; return; }
      o.n++; if (l.node < 2000) { o.partial = true; return; }
      o.all[l.node] = 1; if (!first) o.near[l.node] = 1;
    });
    o.open = o.partial;
    (r.ears || []).forEach(function (l) { o.open = true; if (l.node >= 2000) o.ears[l.node] = 1; });
    o.deep = !!first || !o.partial;
    return o;
  }
  function meet(a, b) { return Object.keys(a).some(function (k) { return b[k]; }); }
  /* 'linked' and 'free' only on proof. x, t = node numbers; xs, ts = our looks at them, or null when we have none.
     A one-way or still connecting link (ears) is no proof of either: it may be the start of a second path. */
  function tie(x, t, xs, ts) {
    var X = xs && xs.ok, T = ts && ts.ok;
    if ((X && xs.all[t]) || (T && ts.all[x]) || (X && T && meet(xs.all, ts.all))) return 'linked';
    if ((X && xs.ears[t]) || (T && ts.ears[x]) || (X && T && (meet(xs.ears, ts.all) || meet(ts.ears, xs.all) || meet(xs.ears, ts.ears)))) return 'unknown';
    return (X && !xs.open) || (T && !ts.open) ? 'free' : 'unknown';
  }
  function group(n) { return (D.groups || []).filter(function (g) { return g.indexOf(n) >= 0; })[0]; }      // linked together on the build day
  function hubOf(n) { var g = group(n) || []; return g.indexOf(PRA) >= 0 ? PRA : g.indexOf(BIG) >= 0 ? BIG : 0; }
  /* The whole answer for "from repeater x to node t". who = what we know about a typed node: {s: 'wait' | 'ok' | 'none' | 'fail', call}. */
  function judge(x, t, xs, ts, who) {
    if (ours(t) || ours(x)) return { s: 'ours' };
    if (x === t) return { s: 'same' };
    var X = xs && xs.ok, T = ts && ts.ok, hx = hubOf(x), ht = hubOf(t), typed = !BY[t] && !D.hubs[t], named = who && who.s === 'ok';
    var has = function (h) { return !!((X && (xs.all[h] || xs.ears[h])) || (T && (ts.all[h] || ts.ears[h]))); };
    var half = function (l) { return l && l.ok && !l.deep; };      // it has links that we did not follow yet
    var v = { s: tie(x, t, xs, ts), near: !!((X && xs.near[t]) || (T && ts.near[x])), big: null, silent: !!(xs && !xs.ok), typed: typed,
      there: T ? { n: ts.n, more: ts.open, hides: ts.partial } : null, here: X ? { n: xs.n, more: xs.open } : null,
      likely: !!group(x) && group(x) === group(t) };
    if (v.s === 'linked') return v;
    if (hx === PRA || ht === PRA || (named && who.call === 'AB7BS') || has(PRA)) { v.s = 'owner'; return v; }
    if (typed && !named && (!T || !who || who.s === 'wait')) { v.s = 'whose'; return v; }       // nobody can say whose node it is
    if (v.s === 'free' && ((typed && !(T && named)) || half(xs) || half(ts))) v.s = 'unknown';  // not linked, but we can't say what it brings along
    if (has(BIG) || t === BIG) v.big = { name: 'the Alaska hub', now: true };
    else if ((X && xs.n >= MANY) || (T && ts.n >= MANY)) v.big = { name: 'a large hub', now: true };
    else if ((hx === BIG && !(X && !xs.open)) || (ht === BIG && !(T && !ts.open))) v.big = { name: 'the Alaska hub', now: false };
    return v;
  }
  function others(o) { return (o.more ? 'at least ' : '') + o.n + ' other node' + (o.n === 1 ? '' : 's'); }
  /* What the panel says and which keys it shows. Connect codes: only in 'free', or after one more tap where gate is set. */
  function advice(x, t, v) {
    var CHECK = ['*70', '', 'Check what is linked'], codes = [['*3', t, 'Connect'], ['*1', t, 'Disconnect'], ['*2', t, 'Listen only']];
    var a = { cls: '', head: '', say: [], keys: [CHECK], gate: '', more: [] }, th = v.there, he = v.here;
    if (v.s === 'wait') { a.head = 'Checking the links\u2026'; return a; }
    if (v.s === 'same') { a.head = 'That is this repeater. Pick another one.'; a.keys = []; return a; }
    if (v.s === 'ours') { a.head = 'That node can\u2019t be used here.'; a.keys = []; return a; }
    if (v.s === 'linked') {
      a.cls = 'ok'; a.head = 'Already linked, just talk';
      a.say.push('They are linked ' + (v.near ? 'to each other' : 'through another node') + ' now. A second link would make an audio loop, so there is no connect code.');
      if (v.near) a.keys.push(['*1', t, 'Disconnect, only if you made this link']);
      return a;
    }
    if (v.s === 'owner' || v.s === 'whose') {
      a.cls = 'warn'; a.head = 'Ask the owner first';
      a.say.push(v.s === 'owner' ? 'This is on the PRA hub. Linking to it needs the owner\u2019s approval, so there is no connect code.'
        : 'We can\u2019t tell whose node this is, so there is no connect code. Some owners must approve a link first.');
      return a;
    }
    if (v.big) {
      var many = Math.floor((((D.hubs || {})[BIG] || {}).links || 41) / 10) * 10;
      a.cls = 'warn';
      a.say.push('Stop and think: one of these ' + (v.big.now ? 'is on ' : 'was on ') + v.big.name + (v.big.now ? '' : ' when this list was made') +
        (v.big.name === 'the Alaska hub' ? ', over ' + many + ' nodes' : '') + '. Linking would join all of them.');
    }
    if (v.s === 'free') {
      a.head = 'Not linked right now';
      if (!th) a.say.push('We can\u2019t see what else is linked on that side.');
      else if (th.n) a.say.push('Connecting also joins ' + others(th) + ' on that side.');
      if (!v.big && (!th || th.hides)) a.say.push('There may be a large hub behind it.');
      if (!he) a.say.push('We can\u2019t see what this repeater is linked to. That would join too.');
      else if (he.n) a.say.push('This repeater is already linked to ' + others(he) + '. ' + (he.n === 1 && !he.more ? 'It' : 'They') + ' would join too.');
      if (!a.say.length) a.say.push('Listen first, then connect.');
    } else {      // his own ear decides. *70 reads out only the nodes linked straight to this repeater, so ANY other number may be the way there.
      a.cls = 'warn'; a.head = 'Can\u2019t tell if they are linked';
      if (v.silent) a.say.push('This repeater\u2019s node isn\u2019t reporting right now, so it may not answer.');
      if (v.likely) a.say.push('They were linked when this list was made, so they probably still are.');
      if (he && he.n) a.say.push('This repeater is linked to ' + others(he) + ' now, and we can\u2019t see everything behind ' + (he.n === 1 && !he.more ? 'it.' : 'them.'));
      if (v.typed) a.say.push('A PRA repeater needs the owner\u2019s approval first.');
      a.say.push('Key *70 and listen. It says its own number first, ' + x + '. If it then names ' + t + ', just talk.');
      a.say.push('If it names any other node, they may already be linked. Don\u2019t connect. Ask on the air first.');
    }
    if (v.s === 'free' && !v.big) a.keys = a.keys.concat(codes);
    else { a.more = codes; a.gate = v.s === 'free' ? 'I understand. Show the codes' : 'It named no other nodes. Show the codes'; }
    return a;
  }

  root.HoldenNear = { rank: rank, miles: miles, dir: dir, toRoad: toRoad, match: match, places: places, typedNode: typedNode, facts: facts, mark: mark,
    title: title, farSay: farSay, look: look, tie: tie, judge: judge, advice: advice, ours: ours, button: function () {}, close: function () {} };
  if (!root.document) return;

  /* ==== the screen ==== */
  var doc = root.document, S = null, E = {}, box = null, seq = 0, seen = {}, missed = {}, corbJob = null, timer = 0;
  var CSS = [      // z-index 44 = the same as Find, and later in the page: over Find, under the "... is on HOLDEN1" banner (45)
    '#near{position:fixed;left:0;right:0;top:0;bottom:0;z-index:44;background:var(--bg);display:flex;flex-direction:column}',
    '.nrb{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:10px 16px calc(24px + var(--sab))}',
    '.nrb>*{max-width:560px;margin-left:auto;margin-right:auto}',
    '.nrback{flex:none;width:48px;height:48px;margin-left:-10px;border:0;background:none;color:var(--sky);font-size:36px;font-weight:700;line-height:1;padding:0 0 4px}',
    '.nrpark{margin-bottom:10px;padding:8px 12px;border:2px solid var(--amber);border-radius:12px;color:var(--amber);font-weight:800;font-size:17px;text-align:center}',
    '.nrgo{display:block;width:100%;min-height:64px;margin:10px 0 4px;padding:10px 14px;border:2px solid var(--sky);border-radius:14px;background:var(--panel2);text-align:left}',
    '.nrgo b{display:block;font-size:20px;line-height:1.2;color:var(--sky)}.nrgo span{display:block;font-size:15px;line-height:1.3;color:var(--mut)}',
    '.nrpick{display:flex;flex-wrap:wrap;gap:8px}.nrpick>*{flex:1 1 140px;min-width:0}#near input,#near select{font-size:18px;min-height:52px}#nrq{margin-top:8px}',
    '#near p{margin-top:8px;margin-bottom:8px;font-size:16px;line-height:1.35;color:var(--mut);overflow-wrap:anywhere}#near p.w{color:var(--amber);font-weight:700}',
    '#near .nrwide{display:block;width:100%;margin:8px 0;overflow-wrap:anywhere}',
    '.nrr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;width:100%;margin:0 0 10px;padding:12px 14px;border:1px solid var(--bd);border-radius:14px;background:var(--panel);text-align:left;line-height:1.3}',
    '.nrr>*{min-width:0;overflow-wrap:anywhere;grid-column:1/-1}.nrr .pl{grid-column:1;font-size:19px;font-weight:800}.nrr .mi{grid-column:2;font-size:19px;font-weight:800;text-align:right;color:var(--sky);white-space:nowrap}',
    '.nrf b{font-size:26px;line-height:1.25;margin-right:10px;font-variant-numeric:tabular-nums}.nrf span{font-size:17px;margin-right:10px;display:inline-block}.nrf small{display:block;font-size:15px;color:var(--mut)}',
    '.nrr .nd{font-size:16px;color:var(--mut)}.nrr .st{font-size:16px;font-weight:700;color:var(--mut)}#near .ok{color:var(--green)}#near .warn{color:var(--amber)}',
    '.nrd .nrf{margin-bottom:10px}.nrd .nrf b{display:block;font-size:42px;line-height:1.1}.nrd .nrf span{font-size:22px;font-weight:700}.nrd .nd{font-size:20px;font-weight:700}',
    '.nrd label{display:block;margin-top:14px;margin-bottom:6px;font-size:19px;font-weight:800}.nrd select{font-weight:700}#nrnum{margin-top:8px}',
    '#near .nrv{margin-top:12px;padding:12px 14px;border:2px solid var(--bd2);border-radius:14px;background:var(--panel);color:var(--tx)}#near .nrv.ok{border-color:var(--green)}#near .nrv.warn{border-color:var(--amber)}',
    '.nrv h3{margin:0;font-size:24px;line-height:1.15}.nrv h3:focus,.nrk:focus,#nrh:focus{outline:none}#near .nrv p{font-size:18px;color:var(--tx)}',
    '.nrk{margin:12px 0 0;padding:0;list-style:none}.nrk li{padding:10px 0;border-top:1px solid var(--bd)}.nrk span{display:block;font-size:19px;font-weight:700;color:var(--mut)}',
    '.nrk b{display:block;font-family:var(--mono);font-size:clamp(34px,11vw,46px);line-height:1.1;overflow-wrap:anywhere}.nrk b i{font-style:normal;margin-right:.28em}',
    '#near .nrv .nrwide{min-height:60px;font-size:19px;border:2px solid var(--amber)}'].join('\n');

  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }
  function add(host, tag, cls, text) { var e = el(tag, cls, text); host.appendChild(e); return e; }
  function put(e, t) { if (e.textContent !== t) e.textContent = t; }       // written only when it changes: a screen reader hears it once
  function focus(e) { try { e.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } }
  function online() { return root.navigator.onLine !== false; }
  function known(n) { var o = seen[n]; return o && online() && Date.now() - o.at < HOLD ? o.v : null; }    // no signal = nothing is known
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }

  /* one look at a node, through asldir.js. deep = follow its links too. A failure stores nothing: that is "can't tell".
     A node we followed before is followed again when it is refreshed, so the panel does not step back while he reads it. */
  function ask(n, deep, gone) {
    var o = seen[n], A = root.HoldenASL;
    deep = deep || !!known(n) && o.v.deep;
    if ((o && Date.now() - o.at < FRESH && (o.v.deep || !o.v.ok || !deep)) || Date.now() - (missed[n] || 0) < 15000 || !A || !online()) return Promise.resolve();
    return A.reach(n, function () { return true; }).then(function (r) {              // "true" = this node only, one request
      var first = look(r), at = Date.now();
      if (!deep || !first.ok || first.deep) { seen[n] = { at: at, v: first }; return 0; }
      return A.reach(n, gone).then(function (all) { var v = look(all, first); v.deep = !gone(); seen[n] = { at: at, v: v }; });
    }).catch(function () { missed[n] = Date.now(); });      // so one check does not ask a dead node twice
  }
  function corbett() {
    if (corbJob) return corbJob;
    var my = S;
    corbJob = ask(CORB, true, function () { return S !== my; }).then(function () { corbJob = null; paintLinks(); });
    return corbJob;
  }
  /* enough looks to answer "x to t". It stops early only when no connect code can follow: "not linked" alone is not enough,
     because a large hub or the PRA hub can sit behind the next node. quiet = a refresh: no "Checking" */
  function check(quiet) {
    var my = S, x = S.x, t = S.t, id = ++S.job;
    function gone() { return S !== my || S.job !== id; }
    function unsettled() { return !gone() && !{ linked: 1, owner: 1 }[judge(x, t, known(x), known(t), S.who).s]; }
    function first(n) { return n === CORB ? corbett() : ask(n, false, gone); }
    if (!quiet) S.late = false;
    paintPanel();
    if (!t || { owner: 1, same: 1, ours: 1 }[judge(x, t, null, null, S.who).s]) return;
    var w = setTimeout(function () { if (!gone()) { S.late = true; paintPanel(); } }, WAIT);
    first(t).then(function () { return gone() ? 0 : first(x); })
      .then(function () { return unsettled() ? ask(x, true, gone) : 0; })
      .then(function () { return unsettled() ? ask(t, true, gone) : 0; })
      .then(function () { clearTimeout(w); if (gone()) return; S.late = true; paintPanel(); paintLinks(); });
  }

  /* ---- the list ---- */
  function linkText(n) {
    if (n === CORB) return ['This is the Corbett repeater', ''];
    var s = tie(n, CORB, known(n), known(CORB));
    if (s === 'linked') return ['\u25CF Linked to Corbett now', 'ok'];
    if (s === 'free') return ['Not linked to Corbett', ''];
    if (corbJob && !known(CORB) && online()) return ['Checking the link to Corbett\u2026', ''];
    return ['Linked to Corbett? Can\u2019t tell' + (known(CORB) && !known(n) ? ' yet. Tap to check' : ''), ''];
  }
  function paintLinks() {
    if (!S) return;
    Object.keys(S.st).forEach(function (n) { var l = linkText(+n); put(S.st[n], l[0]); S.st[n].className = 'st ' + l[1]; });
    put(E.live, known(CORB) ? 'Links to Corbett checked ' + clock(seen[CORB].at) + '.' : corbJob && online() ? 'Checking links\u2026' : 'Can\u2019t check links right now. The list still works.');
  }
  function freq(f) {
    var p = el('div', 'nrf'), m = mark(f);
    add(p, 'b', '', f.mhz); facts(f).forEach(function (t) { p.appendChild(doc.createTextNode(' ')); add(p, 'span', / not confirmed$/.test(t) ? 'warn' : '', t); });
    add(p, 'small', m.c, m.t); return p;
  }
  function row(o) {
    var r = o.r, b = el('button', 'nrr'), m; b.dataset.n = r.n;
    add(b, 'div', 'pl', r.place); m = add(b, 'div', 'mi');
    if (o.mi !== null) {
      add(m, 'span', '', far(o.mi) + ' mi' + (o.dir ? ' ' + o.dir : '')).setAttribute('aria-hidden', 'true');
      add(m, 'span', 'sr', farSay(o.mi) + (o.dir ? ' ' + SAY[o.dir] : '') + (S.from.pts ? ' from the road' : ''));
    } else if (S.from) m.textContent = '? mi';
    r.f.forEach(function (f) { b.appendChild(freq(f)); });
    add(b, 'div', 'nd', 'Node ' + r.n + ' \u00B7 ' + r.call + (r.site ? ' \u00B7 ' + r.site : ''));
    S.st[r.n] = add(b, 'div', 'st'); return b;
  }
  /* the line above the list. He drives on while this is open, so an old location is never called "now". */
  function paintMsg() {
    var f = S.from, old = !!(f && f.me && Date.now() - f.at > MOVED);
    put(E.msg, S.msg || (!f ? 'All repeaters by name. Pick a town or road to sort by distance.'
      : old ? 'Closest first, from where you were at ' + clock(f.at) + '. Tap Use my location to update.' : (f.pts ? 'Closest to the road first: ' : 'Closest first, from ') + f.name + '.'));
    E.msg.className = S.bad || (old && !S.msg) ? 'w' : '';
  }
  function paintList() {
    var q = E.q.value.trim(), hits = places(q), list = rank(match(q), S.from), lim = S.all || q ? 999 : 12, L = E.list;
    S.order = rank(D.reps, S.from); S.st = {}; L.textContent = '';
    hits.forEach(function (p) { add(L, 'button', 'b nrwide', (p.pts ? 'Along ' : 'Near ') + p.name).onclick = function () { E.q.value = ''; start(p); focus(E.h); }; });
    paintMsg();
    if (!q && S.from && list[0].mi > 100) add(L, 'p', 'w', 'Nothing close. This list covers Oregon and the Washington side of the Columbia.');
    list.slice(0, lim).forEach(function (o) { L.appendChild(row(o)); });
    if (list.length > lim) add(L, 'button', 'b nrwide', 'Show all ' + list.length).onclick = function () { S.all = true; paintList(); focus(L.querySelectorAll('.nrr')[lim]); };
    if (!list.length) add(L, 'p', '', hits.length ? 'No repeater has that name. Use the place above.' : 'No match here. Go back and type it in Find to search every network.');
    paintLinks();
  }
  /* from here on, measure from this place (null = none). Any answer still coming from the phone's location is ignored. */
  function start(from, msg, bad) {
    seq++; S.from = from; S.msg = msg || ''; S.bad = !!bad; S.all = false; E.pick.value = '';
    if (from && !from.me) (from.pts ? D.stretches : D.towns).forEach(function (x, i) { if ((from.pts ? x.name : x[0]) === from.name) E.pick.value = (from.pts ? 'r' : 't') + i; });
    paintList(); E.scroll.scrollTop = 0;
  }
  function locate() {
    var geo = root.navigator.geolocation, my;
    if (!geo) { start(S.from, 'This phone won\u2019t share a location here. Pick a town or road, or type.', true); return; }
    start(S.from, 'Finding where you are\u2026 You can pick a town or road instead.'); my = seq;
    geo.getCurrentPosition(function (p) {
      if (S && seq === my) start({ me: true, at: Date.now(), name: 'where you are now' + (p.coords.accuracy > 8000 ? ' (rough location)' : ''), lat: p.coords.latitude, lon: p.coords.longitude });
    }, function (e) {
      if (S && seq === my) start(S.from, (e && e.code === 1 ? 'Location is off for this app.' : 'Couldn\u2019t get your location.') + ' Pick a town or road, or type.', true);
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: S.from && S.from.me ? 0 : 60000 });
  }

  /* ---- one repeater, and how to dial from it ---- */
  function show(n) {
    var r = BY[n], o = S.order.filter(function (x) { return x.r === r; })[0], d = E.dial, s;
    function opt(text, v) { s.appendChild(new root.Option(text, v)); }
    S.x = n; S.t = n === CORB ? 0 : CORB; S.who = null; S.gate = ''; S.key = null; d.textContent = ''; put(E.h, r.place);
    add(d, 'div', 'nrpark', 'Set this up while parked');
    r.f.forEach(function (f) { d.appendChild(freq(f)); });
    add(d, 'div', 'nd', 'Node ' + n + ' \u00B7 ' + r.call);
    add(d, 'p', '', (r.site ? r.site + ' \u00B7 ' : '') + (o.mi === null ? 'Distance not known' : farSay(o.mi) + ' ' + (S.from.pts ? 'from the road' : (SAY[o.dir] || 'away') + (!S.from.me ? '' : (o.dir ? ' of' : ' from') + ' where you were at ' + clock(S.from.at)))));
    if (!r.reports) add(d, 'p', 'w', 'Its node was not reporting when this list was made, so linking may not work.');
    add(d, 'label', '', 'How to dial: connect to').htmlFor = 'nrto';
    s = E.to = add(d, 'select'); s.id = 'nrto';
    if (n === CORB) opt('Pick a repeater', ''); else opt('Corbett ' + BY[CORB].f[0].mhz + ' (' + CORB + ')', CORB);
    S.order.forEach(function (x) { if (x.r.n !== n && x.r.n !== CORB) opt(title(x.r) + ' (' + x.r.n + ')', x.r.n); });
    opt('Type a node number\u2026', 'type');
    s.onchange = function () { var v = E.to.value, ty = v === 'type'; E.typed.hidden = !ty; S.t = ty ? 0 : +v; S.who = null; S.gate = ''; if (ty) { put(E.who, ''); E.num.value = ''; focus(E.num); } check(); };
    E.typed = add(d, 'div'); E.typed.hidden = true;
    s = E.num = add(E.typed, 'input'); s.id = 'nrnum'; s.inputMode = 'numeric'; s.autocomplete = 'off'; s.maxLength = 7; s.placeholder = 'Node number'; s.setAttribute('aria-label', 'Node number to connect to');
    s.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); typed(); } };
    s.oninput = function () { if (S.t) { S.t = 0; S.job++; put(E.who, ''); paintPanel(); } };      // the codes must never show a number that is no longer in the box
    add(E.typed, 'button', 'b nrwide', 'Use this number').onclick = typed;
    E.who = add(E.typed, 'p'); E.who.setAttribute('role', 'status');
    E.panel = add(d, 'div', 'nrv');
    add(d, 'p', '', 'On your radio, on this repeater: hold talk, press the keys, let go, then listen. This app keys nothing and links nothing.');
    add(d, 'p', '', 'Owners can change these codes. Listen first, give your callsign, drop only a link you made.');
    E.scroll.hidden = true; d.hidden = false; d.scrollTop = 0; focus(E.h); check();
  }
  function typed() {
    var n = typedNode(E.num.value), my = S, x = S.x;
    function same() { return S === my && S.x === x && S.t === n; }
    S.who = null; S.gate = ''; E.num.blur();
    if (!n || ours(n)) { S.t = 0; S.job++; put(E.who, n ? 'That node can\u2019t be used here.' : 'Type a public node number: 4 to 7 digits.'); paintPanel(); return; }
    S.t = n; if (BY[n]) { check(); put(E.who, n + ' is ' + BY[n].call + ' \u00B7 ' + title(BY[n])); return; }
    var w = S.who = { s: 'wait', call: '' };      // no connect code until we know whose it is
    function who(s, call) { w.s = s; w.call = call || ''; if (S === my && S.who === w) paintPanel(); }
    setTimeout(function () { if (w.s === 'wait') who('fail'); }, WAIT); put(E.who, 'Looking up ' + n + '\u2026'); check();
    (root.HoldenASL ? root.HoldenASL.load('asldir.txt?v=20261223') : Promise.reject()).then(function (all) {
      var r = all.filter(function (a) { return a.node === n; })[0]; who(r ? 'ok' : 'none', r && r.call); if (!same()) return;
      put(E.who, r ? n + ' is ' + [r.call, r.desc, r.city].filter(Boolean).join(' \u00B7 ') : n + ' is not in our copy of the node list. Check the number.');
    }).catch(function () { who('fail'); if (same()) put(E.who, 'Can\u2019t look up who ' + n + ' is right now. Check the number.'); });
  }
  function keys(list) {
    var u = el('ul', 'nrk'); u.tabIndex = -1;
    list.forEach(function (k) {
      var l = add(u, 'li'), b = add(l, 'b'); b.setAttribute('aria-hidden', 'true'); add(b, 'i', '', k[0]); if (k[1]) b.appendChild(doc.createTextNode(k[1]));
      add(l, 'span', 'sr', 'star ' + (k[0].slice(1) + k[1]).split('').join(' ') + ':'); add(l, 'span', '', k[2]);
    });
    return u;
  }
  function paintPanel() {
    var p = E.panel, t, v, a, id, key, had, h;
    if (!S || !S.x || !p) return;
    t = S.t; had = p.contains(doc.activeElement);
    if (!t) { S.key = null; p.className = 'nrv'; p.textContent = ''; add(p, 'h3', '', E.to.value === 'type' ? 'Type the node number above' : 'Pick a repeater above'); return; }
    v = judge(S.x, t, known(S.x), known(t), S.who); if (v.s === 'whose' && S.who && S.who.s === 'wait' || { unknown: 1, free: 1, whose: 1 }[v.s] && !S.late && online()) v = { s: 'wait' };
    a = advice(S.x, t, v); id = t + v.s + (v.big ? v.big.name : ''); if (S.gate !== id && v.s !== 'wait') S.gate = '';
    key = JSON.stringify([t, a, S.gate]); if (key === S.key) return;       // nothing new: no jump under a thumb
    S.key = key; p.className = 'nrv ' + a.cls; p.textContent = ''; h = add(p, 'h3', a.cls, a.head); h.tabIndex = -1;
    a.say.forEach(function (s) { add(p, 'p', '', s); }); put(E.sr, a.head + '. ' + a.say.join(' '));
    p.appendChild(keys(a.keys));
    if (a.gate && S.gate) p.appendChild(keys(a.more));
    else if (a.gate) {
      var at = Date.now();
      add(p, 'button', 'b nrwide', a.gate).onclick = function () { if (Date.now() - at < 350) return; S.gate = id; paintPanel(); focus(p.querySelectorAll('.nrk')[1]); };
    }
    if (had) focus(h);
  }

  function build() {
    var t, s, h; doc.head.appendChild(el('style', '', CSS));
    box = el('div'); box.id = 'near'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'nrh');
    t = add(add(box, 'div', 'fdtop'), 'div', 'fdhd'); t.style.marginBottom = '0';
    s = add(t, 'button', 'nrback', '\u2039'); s.setAttribute('aria-label', 'Back'); s.onclick = back;
    E.h = add(t, 'h2', '', 'Near me'); E.h.id = 'nrh'; E.h.tabIndex = -1;
    E.sr = add(box, 'div', 'sr'); E.sr.setAttribute('role', 'status');
    s = E.scroll = add(box, 'div', 'nrb'); add(s, 'div', 'nrpark', 'Set this up while parked');
    h = add(s, 'div', 'nrpick'); add(h, 'button', 'b go', 'Use my location').onclick = locate;
    t = E.pick = add(h, 'select'); t.setAttribute('aria-label', 'Pick a town or road'); t.appendChild(new root.Option('Town, road', ''));
    function group(name, list, letter, text) {
      var g = add(t, 'optgroup'); g.label = name;
      list.map(function (x, i) { return [text(x), letter + i]; }).sort(letter === 't' ? function (a, b) { return a[0].localeCompare(b[0]); } : function () { return 0; }).forEach(function (x) { g.appendChild(new root.Option(x[0], x[1])); });
    }
    group('Roads', D.stretches, 'r', function (x) { return x.name; }); group('Towns', D.towns, 't', function (x) { return x[0]; });
    t.onchange = function () { var v = t.value, i = +v.slice(1); start(!v ? null : v[0] === 'r' ? roadFrom(D.stretches[i]) : townFrom(D.towns[i])); };
    var q = E.q = add(s, 'input'); q.id = 'nrq'; q.type = 'text'; q.autocomplete = 'off'; q.spellcheck = false; q.placeholder = 'Or type a town or callsign';
    q.setAttribute('aria-label', 'Type a town, road, callsign, frequency or node number'); q.setAttribute('enterkeyhint', 'search');
    q.oninput = paintList; q.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); q.blur(); } };
    E.msg = add(s, 'p'); E.msg.setAttribute('role', 'status'); E.list = add(s, 'div'); E.live = add(s, 'p');
    add(s, 'p', '', 'Confirmed means more than one source agrees on the settings, not that the repeater is on the air. Distances are straight lines, not coverage. Your location stays on this phone. List made ' + D.built + '.');
    E.list.addEventListener('click', function (e) { var b = e.target.closest('.nrr'); if (b) { E.q.blur(); show(+b.dataset.n); } });
    E.dial = add(box, 'div', 'nrb nrd'); E.dial.hidden = true; doc.body.appendChild(box);
    root.addEventListener('offline', repaint); root.addEventListener('online', tick); doc.addEventListener('visibilitychange', tick);
  }
  function repaint() { if (S) { paintMsg(); paintLinks(); paintPanel(); } }
  function tick() { if (!S || doc.hidden) return; repaint(); if (!online()) return; corbett(); if (S.x) check(true); }
  function open() {
    S = { from: null, st: {}, order: [], x: 0, t: 0, job: 0, who: '', gate: '', key: null, late: false, all: false, msg: '', bad: false };
    E.q.value = ''; E.panel = null; put(E.h, 'Near me'); put(E.sr, ''); E.dial.hidden = true; E.scroll.hidden = false; box.hidden = false; focus(E.h);
    clearInterval(timer); timer = setInterval(tick, 20000); corbett(); locate();
  }
  function back() {
    if (!S) return;
    if (!S.x) { close(); var g = doc.querySelector('.nrgo'); if (g) focus(g); return; }
    var n = S.x; S.x = 0; S.job++; E.panel = null; E.dial.hidden = true; E.dial.textContent = ''; E.scroll.hidden = false;
    put(E.h, 'Near me'); put(E.sr, ''); paintLinks(); focus(E.list.querySelector('[data-n="' + n + '"]') || E.h);
  }
  function close() { if (!S) return; seq++; S = null; clearInterval(timer); box.hidden = true; E.panel = null; E.list.textContent = ''; E.dial.textContent = ''; }   // the location goes with S
  /* our keys first: Find is still open underneath and listens for the same two */
  doc.addEventListener('keydown', function (e) {
    if (!S || (e.key !== 'Escape' && e.key !== 'Tab')) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); back(); return; }
    var f = Array.prototype.filter.call(box.querySelectorAll('button,input,select'), function (x) { return x.offsetParent !== null; }), a = f[0], z = f[f.length - 1], c = doc.activeElement;
    if (!box.contains(c)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey ? c === a || c === E.h : c === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  }, true);
  root.HoldenNear.button = function (host) {
    if (!D.reps.length) return;
    if (!box) build();
    var b = add(host, 'button', 'nrgo'); b.dataset.fk = 'near'; add(b, 'b', '', 'Near me'); add(b, 'span', '', 'Repeaters with a node, and how to dial Corbett'); b.onclick = open;
  };
  root.HoldenNear.close = close;
})(typeof window !== 'undefined' ? window : globalThis);
