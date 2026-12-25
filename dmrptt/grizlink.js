/* grizlink.js (12-25, offline build, NOT live): "Grizzly and Corbett" inside Find. Are the two repeaters linked right now,
   directly or through the hubs, and which code links or unlinks them on AllStar's phone line.
   This file never tunes, links, transmits or places a call by itself. "Call" is a plain phone link that he taps; it holds
   the public number only (an iPhone refuses * and # in a phone link). It never asks for, keeps or sends the AllStar PIN.
   Asked:  AllStarLink's public stats API, node numbers only, through asldir.js and its shared 12-a-minute counter.
   Rule:   the link code shows only on PROOF that they are not joined: one side's whole network was read, every node in it
           reported, and the other repeater is not in it. Anything less is "can't tell", and that shows no link code, because
           a second path between them is an audio loop.
   Text goes in with textContent only. */
(function (root) {
  'use strict';
  var GRIZ = 551583, CORB = 27584, KHUB = 551584, JHUB = 2554;
  var MAX_LOOKS = 10, HOLD = 150000, AGAIN = 62000, EVERY = 120000;   // looks per check, stop trusting after, soonest re-check (asldir.js allows 12 looks a minute), automatic re-check
  var LINE = '+17632300000', LINE_TEXT = '(763) 230-0000', WHO = ['KJ7DTS'];
  /* Holden Phone's own Link / Unlink buttons (VOIP's half). '' until VOIP has built them: the card then only shows the call by hand. */
  var PHONE = '';

  function priv(n) { return n < 2000; }       // private numbers are used again on many systems: the same one on two sides proves nothing
  function has(list, n) { return list.indexOf(n) >= 0; }

  /* ---- one node: {ok, two:[nodes], ears:[one-way or still connecting], mine, name:{node: words}} or null = no answer ---- */
  function look(A, n) {
    return A.reach(n, function () { return true; }).then(function (r) {      // "true" = this node only, one request
      var o = { ok: !!r.ok, two: [], ears: [], mine: !!r.mine, name: {}, sink: false };
      (r.links || []).forEach(function (l) { o.two.push(l.node); o.name[l.node] = say(l); });
      (r.ears || []).forEach(function (l) { o.ears.push(l.node); });
      o.sink = o.ok && !o.mine && !o.two.length && o.ears.length > 0 && r.ears.every(function (l) { return l.rx; });      // it only listens, on every link: nothing can pass through it
      return o;
    }, function (e) { return e && e.message === 'budget' ? { ok: false, busy: true, two: [], ears: [], name: {} } : null; });
  }
  function say(l) {
    var f = String(l.freq || '').split('/')[0].trim(), city = String(l.city || '').split(',')[0].trim();
    return /^\d{2,3}\.\d/.test(f) ? (city ? city + ' ' : '') + f.replace(/[^\d.].*$/, '') : '';     // '' = a hub or a node with no repeater
  }

  /* Read everything `from` sends to, link by link. Stops at once when it meets `to`.
     -> {s: 'linked' | 'free' | 'unknown', why, all: {node: 1}, name}. 'free' = the whole network was read and `to` is not in it. */
  function walk(ask, from, to, first, room) {
    var all = {}, name = {}, queue = [], why = '', done = {}, cut = false;
    all[from] = 1; done[from] = 1;
    function met() { return !!all[to]; }
    function take(o, start) {
      if (!o || !o.ok) { why = why || (o && o.busy ? 'busy' : 'silent'); return; }
      if (o.sink && !start) return;
      if (o.mine) why = why || 'ours';
      if (o.ears.length) why = why || 'ears';
      o.two.forEach(function (n) {
        if (priv(n)) { why = why || 'private'; return; }
        if (o.name[n]) name[n] = o.name[n];
        if (!all[n]) { all[n] = 1; queue.push(n); }
      });
    }
    function end(s) { return { s: s, why: s === 'unknown' ? why || 'big' : '', all: all, name: name, whole: !cut && (!why || why === 'ours') }; }
    function next() {
      if (met()) return Promise.resolve(end('linked'));
      queue = queue.filter(function (n) { return !done[n]; });
      if (!queue.length) return Promise.resolve(end(why ? 'unknown' : 'free'));
      if (room.n <= 0) { cut = true; return Promise.resolve(end('unknown')); }
      queue.sort(function (a, b) { return (b === JHUB || b === KHUB) - (a === JHUB || a === KHUB); });      // the two hubs first
      var n = queue.shift(); done[n] = 1; room.n--;
      return ask(n).then(function (o) { take(o); return next(); });
    }
    take(first, true); return next();
  }

  /* The whole check. ask(node) -> a look or null. -> {s: 'direct' | 'twice' | 'hubs' | 'free' | 'unknown', why, ours, g: [names], c: [names], more} */
  function check(ask) {
    var room = { n: MAX_LOOKS - 2 };
    return Promise.all([ask(GRIZ), ask(CORB)]).then(function (r) {
      var g = r[0], c = r[1], G = g && g.ok, C = c && c.ok, out = { s: 'unknown', why: '', ours: !!(C && c.mine), g: [], c: [], more: false };
      if ((G && has(g.two, CORB)) || (C && has(c.two, GRIZ))) {
        out.s = 'direct'; if (!G) return out;
        var rest = { ok: true, two: g.two.filter(function (n) { return n !== CORB; }), ears: g.ears, mine: g.mine, name: g.name };      // is there a second way round? the two hubs are looked at first
        return walk(ask, GRIZ, CORB, rest, { n: 3 }).then(function (x) { if (x.s === 'linked') out.s = 'twice'; return out; });
      }
      if ((G && has(g.ears, CORB)) || (C && has(c.ears, GRIZ))) { out.why = 'ears'; return out; }
      if (!G && !C) { out.why = (g && g.busy) || (c && c.busy) ? 'busy' : 'silent'; return out; }
      var a = null, b = null;
      return (G ? walk(ask, GRIZ, CORB, g, room) : Promise.resolve({ s: 'unknown', why: g && g.busy ? 'busy' : 'silent', all: {}, name: {}, whole: false })).then(function (x) {
        a = x;
        if (a.s === 'linked' || !C) return null;
        return walk(ask, CORB, GRIZ, c, room);             // the other side: names of who would join, and a second chance of proof
      }).then(function (y) {
        b = y;
        if (a.s === 'linked' || (b && b.s === 'linked')) { out.s = 'hubs'; return out; }
        /* a one-way link of either repeater into the other's network is not proof of anything */
        if ((C && c.ears.some(function (n) { return a.all[n]; })) || (G && b && g.ears.some(function (n) { return b.all[n]; }))) out.why = 'ears';
        else if (a.s === 'free' || (b && b.s === 'free')) out.s = 'free'; else out.why = a.why || (b && b.why) || 'big';
        out.g = names(a, GRIZ); out.c = b ? names(b, CORB) : [];
        out.more = !a.whole || !b || !b.whole;
        return out;
      });
    });
  }
  function names(w, self) { return Object.keys(w.name).filter(function (n) { return +n !== self; }).map(function (n) { return w.name[n]; }).sort(); }

  /* ---- what the card says. code = the keys after the call connects, '' = none ---- */
  var WHY = {
    busy: 'The app has looked up a lot of nodes this minute. It will check again by itself.',
    silent: 'One of the nodes didn\u2019t answer.',
    ears: 'There is a one-way or half-made link between them or beside them.',
    ours: 'One of our own nodes is linked in, and its links can\u2019t be read here.',
    private: 'A private node is linked in, and nobody can see behind it.',
    big: 'There are too many linked nodes to read them all.'
  };
  function join(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function words(v) {
    var o = { cls: '', head: '', say: [], label: '', code: '', act: '' };
    if (v.s === 'direct') {
      o.cls = 'ok'; o.head = 'Linked to each other';
      o.say.push('Talk on either one and you are heard on both.');
      o.label = 'Unlink, only if you made this link'; o.code = '*1' + CORB; o.act = 'unlink';
    } else if (v.s === 'twice') {
      o.cls = 'warn'; o.head = 'Linked twice: audio loop';
      o.say.push('They are linked to each other and through the hubs too. That can echo or lock up both repeaters.');
      o.label = 'Unlink, if you made the direct link'; o.code = '*1' + CORB; o.act = 'unlink';
    } else if (v.s === 'hubs') {
      o.cls = 'ok'; o.head = 'Linked through the hubs';
      o.say.push('Just talk. Don\u2019t link them again: a second path makes an audio loop.');
      o.say.push('Unlinking by phone won\u2019t separate them. That link belongs to Joel (N7LF) and K7RPT.');
    } else if (v.s === 'free') {
      var all = v.g.concat(v.c);
      o.head = 'Not linked';
      o.say.push('Linking joins everything on both sides' + (all.length ? ', including ' + join(all) : '') + (v.more ? ', and maybe others.' : '.'));
      o.say.push('This can\u2019t tell if a net is on. Listen first.');
      o.label = 'Link'; o.code = '*3' + CORB; o.act = 'link';
    } else {
      o.cls = 'warn'; o.head = 'Can\u2019t tell if they are linked';
      o.say.push(WHY[v.why] || WHY.big);
      o.say.push('So there is no link code here. Listen on both, or ask on the air.');
      o.label = 'Unlink, only if you made a link'; o.code = '*1' + CORB; o.act = 'unlink';
    }
    if (v.ours) o.say.push('One of our own AllStar nodes is on Corbett now too.');
    return o;
  }
  function allowed(call) { return has(WHO, String(call || '').toUpperCase()); }

  root.HoldenGriz = { check: check, look: look, words: words, allowed: allowed, button: function () {}, close: function () {} };
  if (!root.document) return;

  /* ==== the screen ==== */
  var doc = root.document, box = null, E = {}, S = null, timer = 0;
  var CSS = [
    '#griz{position:fixed;left:0;right:0;top:0;bottom:0;z-index:44;background:var(--bg);display:flex;flex-direction:column}#griz[hidden]{display:none}',
    '.gzb{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:10px 16px calc(24px + var(--sab))}.gzb>*{max-width:560px;margin-left:auto;margin-right:auto}',
    '.gzback{flex:none;width:48px;height:48px;margin-left:-10px;border:0;background:none;color:var(--sky);font-size:36px;font-weight:700;line-height:1;padding:0 0 4px}',
    '.gzpark{margin-bottom:10px;padding:8px 12px;border:2px solid var(--amber);border-radius:12px;color:var(--amber);font-weight:800;font-size:17px;text-align:center}',
    '.gzgo{display:block;width:100%;min-height:64px;margin:10px 0 4px;padding:10px 14px;border:2px solid var(--bd2,var(--bd));border-radius:14px;background:var(--panel2);text-align:left}',
    '.gzgo b{display:block;font-size:20px;line-height:1.2;color:var(--sky)}.gzgo span{display:block;font-size:15px;line-height:1.3;color:var(--mut)}',
    '.gzc{padding:14px;border:2px solid var(--bd2,var(--bd));border-radius:14px;background:var(--panel)}.gzc.ok{border-color:var(--green)}.gzc.warn{border-color:var(--amber)}',
    '.gzc h3{margin:0;font-size:25px;line-height:1.15}.gzc.ok h3{color:var(--green)}.gzc.warn h3{color:var(--amber)}.gzc h3:focus,#gzh:focus{outline:none}',
    '#griz p{margin:8px auto;font-size:18px;line-height:1.35;overflow-wrap:anywhere}#griz p.m{font-size:16px;color:var(--mut)}',
    '#griz .gzw{display:block;width:100%;min-height:56px;margin:12px auto 0;font-size:18px}#griz a.gzw{display:grid;place-items:center;box-sizing:border-box;border:2px solid var(--green);border-radius:12px;color:var(--green);font-weight:800;text-decoration:none}',
    '.gzs{margin:14px auto 0;padding:0;list-style:none;counter-reset:s}.gzs li{counter-increment:s;padding:10px 0 10px 34px;border-top:1px solid var(--bd);position:relative;font-size:18px;line-height:1.35}',
    '.gzs li:before{content:counter(s);position:absolute;left:4px;font-weight:800;color:var(--sky)}.gzs b{display:block;font-family:var(--mono);font-size:clamp(32px,10vw,44px);line-height:1.15}'].join('\n');
  function add(host, tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; if (host) host.appendChild(e); return e; }
  function focus(e) { try { e.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } }
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function online() { return root.navigator.onLine !== false; }
  function spell(code) { return code.replace('*', 'star ').replace(/\d/g, '$& ').trim(); }

  function run() {
    if (!S || S.busy || !online() || !root.HoldenASL) { paint(); return; }
    var my = S, A = root.HoldenASL; S.busy = true; S.tried = Date.now(); paint();
    check(function (n) { return S === my ? look(A, n) : Promise.resolve(null); }).catch(function () { return { s: 'unknown', why: 'silent', g: [], c: [] }; })
      .then(function (v) { if (S !== my) return; S.busy = false; S.v = v; S.at = Date.now(); paint(); });
  }
  function fresh() { return S.v && online() && Date.now() - S.at < HOLD; }      // an old answer must not leave a link code on the screen
  function step(u, text, code) { var l = add(u, 'li', '', text), b; if (code) { b = add(l, 'b', '', code); b.setAttribute('aria-hidden', 'true'); add(l, 'span', 'sr', spell(code)); } return l; }
  function paint() {
    if (!S) return;
    var c = E.card, v = fresh() ? S.v : null, w = v ? words(v) : null, key = JSON.stringify([w, v ? S.at : 0, S.busy, online()]), had = c.contains(doc.activeElement);
    E.again.disabled = S.busy || !online() || Date.now() - S.tried < AGAIN; E.again.textContent = S.busy ? 'Checking\u2026' : Date.now() - S.tried < AGAIN ? 'Just checked' : 'Check again';
    if (key === S.key) return;
    S.key = key; c.textContent = ''; c.className = 'gzc ' + (w ? w.cls : '');
    var h = add(c, 'h3', '', w ? w.head : S.busy ? 'Checking\u2026' : online() ? 'Check again to see' : 'No signal'); h.tabIndex = -1;
    if (w) { w.say.forEach(function (t) { add(c, 'p', '', t); }); add(c, 'p', 'm', 'Checked ' + clock(S.at) + '. AllStar\u2019s status can be a minute or two behind.'); }
    else if (!S.busy) add(c, 'p', '', online() ? 'The last check is too old to trust.' : 'This needs the internet.');
    E.sr.textContent = h.textContent + (w ? '. ' + w.say.join(' ') : '');
    E.how.textContent = '';
    if (w && w.code) {
      if (PHONE) { var p = add(E.how, 'a', 'gzw', (w.act === 'link' ? 'Link' : 'Unlink') + ' with Holden Phone'); p.href = PHONE + '#allstar=grizzly-' + w.act; p.target = '_blank'; p.rel = 'noopener'; }
      var a = add(E.how, 'a', 'gzw', (w.act === 'link' ? 'Link' : 'Unlink') + ': call AllStar\u2019s phone line'), u = add(E.how, 'ol', 'gzs'); a.href = 'tel:' + LINE;
      step(u, 'Call ' + LINE_TEXT + ' and choose option 1.');
      step(u, 'Enter Grizzly\u2019s node:', String(GRIZ));
      step(u, 'Enter your AllStar PIN on the call. This app never asks for it.');
      step(u, w.act === 'link' ? 'Listen first. If it\u2019s quiet, give your callsign: *99 to talk, # to stop.' : 'Listen first, and wait for a break.');
      step(u, w.label + ':', w.code);
      step(u, 'Wait to hear it say ' + (w.act === 'link' ? 'connected' : 'disconnected') + ', then hang up.' + (w.act === 'link' ? ' Hanging up doesn\u2019t unlink them.' : ''));
    }
    if (had) focus(h);
  }
  function tick(e) { if (!S || doc.hidden) return; var back = e && e.type === 'visibilitychange', busy = S.v && S.v.why === 'busy'; if (Date.now() - S.tried > (back || busy ? AGAIN : EVERY)) run(); else paint(); }      // back from the call: look again
  function build() {
    var t, s; add(doc.head, 'style', '', CSS);
    box = add(null, 'div'); box.id = 'griz'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'gzh');
    t = add(add(box, 'div', 'fdtop'), 'div', 'fdhd'); t.style.marginBottom = '0';
    s = add(t, 'button', 'gzback', '\u2039'); s.setAttribute('aria-label', 'Back'); s.onclick = back;
    E.h = add(t, 'h2', '', 'Grizzly and Corbett'); E.h.id = 'gzh'; E.h.tabIndex = -1;
    E.sr = add(box, 'div', 'sr'); E.sr.setAttribute('role', 'status');
    s = add(box, 'div', 'gzb'); add(s, 'div', 'gzpark', 'Do this while parked');
    E.card = add(s, 'div', 'gzc'); E.again = add(s, 'button', 'b gzw', 'Check again'); E.again.onclick = run; E.how = add(s, 'div');
    add(s, 'p', 'm', 'Grizzly 147.040 / 440.550 (K7RPT). Corbett 145.410 (N7LF). Opening this screen links nothing and calls nobody.');
    doc.body.appendChild(box);
    root.addEventListener('offline', paint); root.addEventListener('online', tick); doc.addEventListener('visibilitychange', tick);
  }
  function open() { S = { v: null, at: 0, tried: 0, busy: false, key: null }; box.hidden = false; focus(E.h); clearInterval(timer); timer = setInterval(tick, 5000); run(); }
  function close() { if (!S) return; S = null; clearInterval(timer); box.hidden = true; E.card.textContent = ''; E.how.textContent = ''; E.sr.textContent = ''; }
  function back() { close(); var g = doc.querySelector('.gzgo'); if (g) focus(g); }
  doc.addEventListener('keydown', function (e) {      // our keys first: Find is still open underneath
    if (!S || (e.key !== 'Escape' && e.key !== 'Tab')) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); back(); return; }
    var f = Array.prototype.filter.call(box.querySelectorAll('button,a[href]'), function (x) { return x.offsetParent !== null && !x.disabled; }), a = f[0], z = f[f.length - 1], c = doc.activeElement;
    if (!box.contains(c)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey ? c === a || c === E.h : c === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  }, true);
  root.HoldenGriz.button = function (host, call) {
    if (!allowed(call)) return;
    if (!box) build();
    var b = add(host, 'button', 'gzgo'); b.dataset.fk = 'griz'; add(b, 'b', '', 'Grizzly and Corbett'); add(b, 'span', '', 'Are they linked, and how to link or unlink them'); b.onclick = open;
  };
  root.HoldenGriz.close = close;
})(typeof window !== 'undefined' ? window : globalThis);
