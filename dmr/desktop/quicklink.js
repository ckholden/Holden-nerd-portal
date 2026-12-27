/* "Grizzly + Corbett" in one click (12-26), KJ7DTS and KK7ION only: a button in the Linked repeaters box, an item in the Radio menu, and
   .link / .unlink / .links in the message box. A small window has no such box: there the button is the first thing in the Link repeaters card.
   It is the card's own way in (HoldenGriz.seat in /dmrptt/grizlink.js): the same hub, sign-in and check. It never forces a link the hub or the check
   refuses, and never answers the hub's second questions: for those there is the card.
   A click does what the words on the button say, and nothing else:
   - Link: asks the hub, reads AllStar's page, and only then links the two, until somebody unlinks (an older hub, that can't do that: for 4 hours). Anything in doubt = nothing is linked, and the reason is shown.
   - Coming back: the far side dropped one, and the hub links it again by itself. Nothing here does. A click unlinks, and ends that.
   - Unlink: only these two. Another node on the hub stays there.
   - Another node on the hub while these two are not both on it: a link would join it too. So the click opens the card, which asks. It links nothing.
   - No answer after a Link: it may be linked. Until the hub answers, a click unlinks what that click asked for.
   - The hub's list changed during the check (the card, or the other one): nothing is linked.
   Another pair, linked with ".link <a> <b>" or by the other one, is named here but is never this button's to stop: that is .unlink <a> <b>, or the card.
   The hub is asked: see pace(). Never while the window is hidden (but for a check that is running) or he is signed off, and never for anybody else. */
(function (root) {
  'use strict';
  var TWICE = 1000, FIRM = 350, WAIT2 = 120000, SAID = 600000, HALF = 43200000, IDLE = 600000;
  var CAPS = { loop: 'Audio loop', doubt: 'Possible loop', keyed: 'Both sides were on the air at once' }, HOLD = ['loop', 'doubt', 'keyed', 'pause'];      // after these the hub waits 2 minutes itself
  var NO = { joined: 'Already joined another way', toobig: 'Too many nodes there to check', pause: 'Your hub is waiting after the last try', unknown: 'Can\u2019t tell if it would make a loop', badnode: 'That node can\u2019t be linked', blocked: 'That node is on your do-not-link list',
    full: 'Your hub is full', cap: 'Too many links in 10 minutes', off: 'Your hub is switched off', asterisk: 'Your node isn\u2019t running', unregistered: 'AllStar doesn\u2019t see your node', noanswer: 'A repeater didn\u2019t answer', starting: 'Your hub is starting up' };
  var NOTE = { token: 'Your sign-in was old. Click again', busy: 'Your hub is busy with another link', bad: 'Your hub didn\u2019t accept that', nosend: 'That click didn\u2019t go out', notgot: 'Your hub didn\u2019t get that click', unlinkfail: 'Unlinking failed' };
  var DROP = { quiet: 'Quiet for 30 minutes, unlinked', time: 'Time ran out', off: 'Your hub was switched off', restart: 'Your hub restarted', gone: 'Couldn\u2019t keep it linked, gave up' };
  function has(a, x) { return a.indexOf(x) >= 0; }
  function join(a) { return a.length < 2 ? a.join('') : a.length > 3 ? a.slice(0, 2).join(', ') + ' and ' + (a.length - 2) + ' more' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function usual(H) { return H.keeps ? 0 : 4; }      // 0 = until somebody unlinks
  function clock(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function left(ms) {
    if (ms <= 0) return 'time is up'; if (ms < 60000) return 'less than 1 min left';
    var n = Math.ceil(ms / 60000), h = Math.floor(n / 60), m = n % 60; return (h ? h + ' h' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : '') + ' left';
  }

  /* what the button says. H = the hub client's view(). me = {pair, name(n), limit: an older answer than this is not "now", check: the nodes of a click that is
     being worked on, why: {t, at} = what that click found, maybe: the nodes of a link that was on its way when the hub was last heard, un: the last thing sent was an unlink}
     -> {line, rest (the time left, not read out each minute), lamp: off | wait | ok | warn, act: link | unlink | stop | card | '' = no click now, label, on, busy, nodes} */
  function words(H, me) {
    var G = me.pair[0], C = me.pair[1], p = H.pend, j = H.job, L = H.links, on = !!(L[G] && L[C]), now = H.now, last = H.last, list = H.list, others = list.filter(function (n) { return n !== G && n !== C; }), away = H.net !== 'ok' && H.net !== 'old';
    var said = H.note && now - me.noteAt < WAIT2 ? H.note : null, nt = said && me.un ? NOTE[said.k] || '' : '';      // nt = why the last Unlink or Stop did nothing
    function names(a) { return join(a.map(me.name)); }
    function are(a) { return names(a) + (a.length > 1 ? ' are' : ' is'); }
    function ours(a) { return has(a, G) || has(a, C); }
    function only(a) { return a.every(function (n) { return n === G || n === C; }); }
    function about(a) { return only(a) || !on; }      // while these two are linked, a job for another node does not hide that
    function say(line, lamp, act, more) { var o = { line: line, rest: '', lamp: lamp, act: act, label: { link: 'Link', unlink: 'Unlink', stop: 'Stop', card: 'Open\u2026', '': on ? 'Unlink' : 'Link' }[act], on: false, busy: false, nodes: me.pair }; for (var k in more) o[k] = more[k]; return o; }
    function work(line, a, by) { return only(a) ? say((nt ? nt + '. ' : '') + line, 'wait', 'stop', { busy: true, nodes: a }) : say((by || 'Your hub') + ' is linking ' + names(a) + '\u2026', 'wait', '', { busy: true }); }
    function doubt(t, a) { return only(a) ? say(t + '. It may be linked.', 'warn', 'unlink', { nodes: a }) : say(t + '. ' + names(a) + ' may be linked.', 'warn', ''); }
    if (me.check && about(me.check)) return work('Checking for a loop\u2026', me.check);
    if (p && p.kind === 'unlink' && (p.all || ours(p.nodes))) return p.lost ? say('No answer. It may still be linked.', 'warn', 'unlink', { nodes: p.all ? me.pair : p.nodes.filter(function (n) { return n === G || n === C; }) }) : say('Unlinking\u2026', 'wait', '', { busy: true, label: 'Unlink' });
    if (p && p.kind === 'link' && about(p.nodes)) return p.lost ? doubt('No answer', p.nodes) : work('Linking\u2026', p.nodes);
    if (H.busy && j && about(j.nodes)) return away ? doubt('No answer', j.nodes) : work(j.by ? j.by + ' is linking them\u2026' : j.state === 'checking' ? 'Checking for a loop\u2026' : 'Linking\u2026', j.nodes, j.by);
    if (H.net === 'denied') return say('This sign-in can\u2019t use the hub.', 'warn', '');
    if (me.maybe && about(me.maybe)) return doubt(nt || (H.net === 'nosignal' ? 'No internet' : H.net === 'signin' ? 'Your sign-in has run out' : H.net === 'lost' ? 'Can\u2019t reach your hub' : 'No answer'), me.maybe);      // until the hub answers, however old its last answer is
    if (!H.at || H.net === 'wait' || now - H.at > me.limit) {      // nobody knows what is on the hub now
      var lost = me.pair.filter(function (n) { return L[n] && L[n].back; }); if (on && lost.length && (H.open || now < H.ends + 60000)) return say((nt || 'Can\u2019t reach your hub') + '. ' + names(lost) + ' had dropped off.', 'warn', 'unlink');
      if (on && (H.open || now < H.ends + 60000)) return say((nt || 'Can\u2019t reach your hub') + '. Linked at ' + clock(H.at) + '.', 'warn', 'unlink');
      return H.net === 'wait' || H.net === 'old' ? say('Asking your hub\u2026', 'off', '') : say(H.net === 'nosignal' ? 'No internet.' : H.net === 'signin' ? 'Your sign-in has run out. Sign off and on again.' : 'Can\u2019t reach your hub.', 'warn', 'link');
    }
    if (on) {
      if (L[G].going || L[C].going) return say('Unlinking\u2026', 'wait', '', { busy: true });
      var by = L[G].by && L[G].by === L[C].by ? ' by ' + L[G].by : '', far = me.pair.filter(function (n) { return !L[n].up; }), add = H.busy && j ? j.nodes.filter(function (n) { return !L[n] || !L[n].up; }) : [], stay = others.filter(function (n) { return !has(add, n); });
      var bk = far.filter(function (n) { return L[n].back; }), next = Math.min.apply(null, bk.map(function (n) { return L[n].next; }));
      if (bk.length) return say((nt ? nt + '. ' : '') + names(bk) + (bk.length > 1 ? ' are' : ' is') + ' coming back' + (next > now ? '. Next try ' + clock(next) + '.' : '\u2026'), nt ? 'warn' : 'wait', 'unlink', { on: true, back: true });
      if (far.length) return say((nt ? nt + '. ' : '') + 'Still reaching ' + names(far) + '\u2026', nt ? 'warn' : 'wait', 'unlink', { on: true, busy: true });
      var too = (stay.length ? '. ' + are(stay) + ' on too, and stay' + (stay.length > 1 ? '' : 's') + ' if you unlink' : '') + (add.length ? '. ' + are(add) + ' being added' : ''), t0 = H.open ? 'until you unlink' : H.ends ? left(H.ends - now) : '';
      return say(nt ? nt + '. Still linked' : 'Linked' + by + too, nt ? 'warn' : 'ok', 'unlink', { on: true, rest: !t0 ? '.' : too && !nt ? '. ' + t0.charAt(0).toUpperCase() + t0.slice(1) : ', ' + t0 });
    }
    if (others.length) return say(are(others) + ' on your hub. A link would join ' + (others.length > 1 ? 'them' : 'it') + ' too.', 'off', 'card');
    function held(t, at, end) {      // a reason, and no new try until the hub allows one
      var ms = at + WAIT2 - now; return ms > 0 ? say(t + '. ' + end + 'Try again in ' + (ms > 60000 ? '2 min' : '1 min') + '.', 'warn', '', { label: 'Wait' }) : say((t + '. ' + end).trim(), 'warn', 'link');
    }
    if (!H.ready) return say((NO[H.why] || 'Your hub isn\u2019t ready') + '.', 'warn', 'link');
    if (me.why && now - me.why.at < WAIT2) return say(me.why.t, 'warn', 'link');
    if (said && !me.un && said.where === 'pair' && NOTE[said.k]) return say(NOTE[said.k] + (/again$/.test(NOTE[said.k]) ? '.' : '. Not linked.'), 'warn', 'link');
    var gone = last && ours(last.nodes) && last.at > H.newest && now - last.at < HALF, no = j && j.state === 'refused' && ours(j.nodes) && now - j.at < SAID;
    if (no && !(gone && last.at > j.at)) {
      var t = j.code === 'tuned' ? 'Your app is on ' + j.who : CAPS[j.code] ? CAPS[j.code] + (j.code === 'loop' ? ' there now' : '') : NO[j.code] || 'Your hub said no';
      return has(HOLD, j.code) ? held(t, j.at, 'Not linked. ') : say(t + '. Not linked.', 'warn', 'link');
    }
    if (gone && CAPS[last.code]) return held(CAPS[last.code] + ', unlinked at ' + clock(last.at), last.at, '');
    if (gone && (DROP[last.code] || last.by)) return say((DROP[last.code] ? DROP[last.code] + ' at ' : last.by + ' unlinked them at ') + clock(last.at) + '.', 'off', 'link');
    return list.length ? say('Only ' + names(list) + ' is on your hub.', 'off', 'link') : say('Not linked by your hub.', 'off', 'link');
  }

  /* ".link", ".unlink", ".links", with a slash too. Words after it name a pair, and after .link a time: 1h, 4h or 12h. -> {k, a: [word, word] | null, bad, h: hours if named} or null = not one of these */
  function parse(raw) {
    var m = /^[./](link|unlink|links)(?:\s+(.*))?$/i.exec(String(raw || '').trim()); if (!m) return null;
    var k = m[1].toLowerCase(), w = (m[2] || '').trim(), t = k === 'link' && /(?:^|\s)(\d+)\s*h(?:ours?|rs?)?$/i.exec(w); if (t) w = w.slice(0, t.index).trim(); var a = w ? w.split(/\s*[+,&]\s*|\s+and\s+/i) : []; if (a.length === 1) a = w.split(/\s+/);
    var o = { k: k, a: w ? a : null, bad: (!!w && (k === 'links' || a.length !== 2 || !a[0] || !a[1])) || (!!t && !has([1, 4, 12], +t[1])) }; if (t) o.h = +t[1]; return o;
  }
  /* one word of a pair -> a node, or 0. Grizzly and Corbett by name; any other one only when the card's own list has it: its number, or a callsign or a town that only one node there has */
  function find(rows, w, pair, can) {
    w = w.toLowerCase().trim(); if (/^griz(zly)?$/.test(w)) return pair[0]; if (w === 'corbett') return pair[1];
    var r = /^\d+$/.test(w) ? rows.filter(function (x) { return x.node === +w; }) : rows.filter(function (x) { return x.call.toLowerCase() === w || x.city.split(',')[0].trim().toLowerCase() === w; });
    return r.length === 1 && can(r[0].node) ? r[0].node : 0;
  }
  var USE = { link: 'Usage: .link  - link Grizzly and Corbett.  .link 4h  - for 1h, 4h or 12h.  .link <node> <node>  - another pair, by number.', unlink: 'Usage: .unlink  - unlink Grizzly and Corbett.  .unlink <node> <node>  - another pair, by number.', links: 'Usage: .links  - what is linked now.' };
  root.HoldenQuick = { words: words, parse: parse, find: find, left: left };
  if (!root.document) return;

  /* ==== on the page ==== */
  var doc = root.document, $ = function (i) { return doc.getElementById(i); }, GZ = root.HoldenGriz; if (!GZ || !GZ.seat || !$('miGriz')) return;
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function set(e, t) { if (e.textContent !== t) e.textContent = t; }      // written only when it changes, so it is read out once
  function attr(e, k, v) { if (e.getAttribute(k) !== v) e.setAttribute(k, v); }
  var css = el('style'); css.textContent = [
    '.ql{display:flex;align-items:center;gap:8px;padding:7px 8px 2px;font-size:14px;line-height:1.25}.ql[hidden]{display:none}.ql i{flex:0 0 auto;box-sizing:border-box;width:13px;height:13px;border:1px solid #000;border-radius:50%;background:#3b3b3b}.ql i.wait,.ql i.warn{background:#ffb020}.ql i.ok{background:#2ee06f;box-shadow:0 0 6px #2ee06f}',
    '.ql>div{flex:1 1 auto;min-width:0;min-height:3.75em;display:flex;flex-direction:column;justify-content:center;overflow-wrap:anywhere}',      // room for its name and two lines: the button stays where it is
    '.con2:not(.conlow) #conLink .ql>div{min-height:5em}',      // in the box three lines, so that Link repeaters below it does not move away under the mouse when the hub answers
    '.window .ql button,div#griz .ql button{flex:0 0 auto;box-sizing:border-box;width:76px;min-width:0;height:36px;padding:0;font-size:14px;font-weight:bold;border-width:2px}.window .ql button.on,div#griz .ql button.on{background:#0b7d25;color:#fff}.ql button[aria-disabled=true]{color:var(--hint)!important;background:var(--face)!important;cursor:default}.ql button:focus-visible{outline:2px dotted currentColor;outline-offset:-5px}',
    '#conLink.quick .rowf{padding-top:3px;justify-content:flex-end}#conLink.quick .rowf>span{display:none}',
    'div#griz .ql{margin:-2px 0 12px;padding:8px 10px;color:var(--ink);background:var(--paper);border:2px solid var(--shadow)}.con2:not(.consmall):not(:has(.body.phone)) div#griz .ql{display:none}',      // in the card only while the box is not there: a small window, the classic console, or the phone over the right column
    '.conlow:not(.consmall) #conLink.quick .rowf{display:none}',      // a low window: this room is for the People box, and Links on the toolbar opens the same card
    '#miQuick.no{color:var(--hint)}'
  ].join('\n'); doc.head.appendChild(css);

  var TALK = 'Let go of the talk button first.';
  var page = null, seat = null, hub = null, who = '', live = false, timer = 0, rows = [], NAMES = {}, asked = false, feeding = false, seenList = '';
  var turn = 0, flash = null, check = null, undid = false, watch = 0, why = null, note = null, noteAt = 0, maybe = null, shown = null, turned = 0, lastClick = -1e9, waits = [], tell = null, moved = Date.now();
  function name(n) { return NAMES[n] || seat.name(n).replace(/^n/, 'N'); }
  function view() { return hub.view(); }
  function now() {      // the words for this moment
    var v = view(); if (v.note !== note) { note = v.note; noteAt = v.now; }
    var o = words(v, { pair: seat.pair, name: name, limit: gap(v) + 35000, check: check, why: why && why.pair ? why : null, noteAt: noteAt, maybe: maybe && maybe.nodes, un: undid });
    if (flash && v.now - flash < 5000) { o.line = TALK; o.rest = ''; }
    return o;
  }
  /* how long until the hub is asked again. Working: every 3 s (the hub client's own pace), but every 15 s once an answer is a minute late. Something is linked:
     40 s, and then the light on this page asks nothing itself (it did so every 45 s). Nothing linked: each minute, or every 5 minutes when nobody has touched
     this window for 10. The card is open: 20 s like the card itself (what the card sees or changes is asked at once: page.held). Per hour: 90 linked, 60 not linked, 12 with nobody there */
  function gap(v) { return v.net === 'denied' ? IDLE : v.list.length ? 40000 : Date.now() - moved > IDLE ? 300000 : 60000; }
  function pace(ms) { var v = view(); if (ms < 5000) return v.at && v.now - v.at > 60000 ? 15000 : ms; if (seat.card() && Date.now() - moved < IDLE) return 20000; return v.net === 'lost' && v.now - v.at < 300000 ? 20000 : gap(v); }

  function row(host, before) {
    var r = el('div', 'ql'), lamp = el('i'), d = el('div'), b = el('button'), line = el('span'), rest = el('span'), w = el('span'), card = host.className === 'gzb'; b.type = 'button'; b.dataset.space = '1'; line.setAttribute('role', 'status');      // data-space: with the keyboard on it, Space presses it and does not talk
    d.appendChild(el('b', '', 'Grizzly + Corbett')); w.appendChild(line); w.appendChild(rest); d.appendChild(w); r.appendChild(lamp); r.appendChild(d); r.appendChild(b); host.insertBefore(r, before);
    b.onclick = function (e) { if (e.detail) this.blur(); click(e.detail); };      // after the mouse no focus is left behind: the space bar talks here
    b.onkeydown = function (e) { if (e.repeat && e.key === 'Enter') e.preventDefault(); };
    rows.push(function (o) {
      r.hidden = !o; if (!o) { line.textContent = rest.textContent = ''; return; }
      if (lamp.className !== o.lamp) lamp.className = o.lamp; set(line, o.line); set(rest, o.rest); set(b, o.label); b.className = o.on && o.lamp === 'ok' ? 'on' : ''; b.style.display = card && o.act === 'card' ? 'none' : '';      // inside the card there is nothing to open: its own Link is right below
      attr(b, 'aria-label', o.act === 'card' ? 'Open Link repeaters' : o.label + ', Grizzly and Corbett'); attr(b, 'aria-disabled', String(!o.act));
    });
  }
  var mi = el('div', 'mi'), mn = el('span'), mk = el('span', 'k'); mi.id = 'miQuick'; mi.dataset.a = 'quicklink'; mi.style.display = 'none'; mi.appendChild(mn); mi.appendChild(mk); $('miGriz').parentNode.insertBefore(mi, $('miGriz').nextSibling);
  mi.addEventListener('click', function () { click(1, true); });
  if ($('conLink')) row($('conLink'), $('conLink').children[1]);
  /* the card is made the first time somebody opens it */
  var inCard = false, make = GZ.button; GZ.button = function () { make.apply(GZ, arguments); var g = doc.querySelector('#griz .gzb'); if (g && !inCard) { inCard = true; row(g, g.firstChild); } if (live) { draw(); hub.look(); } };

  function draw() {
    var o = live ? now() : null; rows.forEach(function (f) { f(o); }); mi.style.display = o ? '' : 'none'; if ($('conLink')) $('conLink').classList.toggle('quick', !!o);
    if (o) {
      if (shown && shown.act !== o.act) turned = Date.now(); shown = o;
      set(mn, (o.act === 'stop' ? 'Stop linking' : o.act === 'unlink' || o.on ? 'Unlink' : 'Link') + ' Grizzly + Corbett' + (o.act === 'card' ? '...' : '')); mi.classList.toggle('no', !o.act);
      set(mk, o.busy ? 'Working' : o.lamp === 'ok' ? o.rest.replace(/^[,. ]+/, '') : o.back ? 'Coming back' : o.act === 'unlink' && !o.on ? 'May be linked' : o.act === '' ? o.label === 'Wait' ? 'Wait' : '' : ''); mi.title = o.line + o.rest;
    } else shown = null;
    if (o && tell) out(o);
  }
  /* a command or the menu gets its answer as a line in the message window */
  function out(o) {
    var t = (o.line + o.rest).replace(/([^.\u2026])$/, '$1.'); var v = view(); if (o.busy) return; if (tell.un && v.net === 'ok' && v.at >= tell.un && !seat.pair.every(function (n) { return v.links[n]; }) && !maybe) t = 'Unlinked.'; else if (o.act === 'card') t += ' Use Link repeaters.';
    if (o.act === 'unlink' && !o.on) { if (tell.said) return; tell.said = true; (tell.menu ? GZ.page.note : page.say)('Grizzly + Corbett: ' + t + ' Unlink, or .unlink, to be sure.'); return; } var say = tell.menu ? GZ.page.note : page.say; tell = null; say('Grizzly + Corbett: ' + t);      // from the menu also in the status bar: a small window shows no messages and no box
  }

  function changed() {      // the hub answered, or didn't, or something was sent
    if (!live) return; var v = view(), k;
    if (v.net === 'denied' && seat.out()) { off(); return; }
    if (v.net === 'ok') {
      feeding = true; seat.saw(v); feeding = false;
      if (!maybe || v.at > maybe.at) maybe = v.busy && v.job && (v.job.mine || v.job.nodes.some(function (n) { return has(seat.pair, n); })) ? { nodes: v.job.nodes, at: v.at } : null;      // only a newer answer ends a doubt
      k = v.list.join() + v.busy; if (k !== seenList) { seenList = k; why = null; seat.cardLook(); }
      if (!asked && v.list.some(function (n) { return /^Node /.test(name(n)); })) { asked = true; learn().catch(function () {}).then(draw); }
    } else if (v.pend && v.pend.lost && v.pend.kind === 'link' && !maybe) maybe = { nodes: v.pend.nodes, at: v.now };
    if (waits.length && v.net !== 'wait') { var w = waits; waits = []; w.forEach(function (f) { if (v.net === 'ok' && v.at >= f.at) f.go(v); else if (v.net === 'ok' || v.pend) waits.push(f); else f.go(null); }); }
    draw();
  }
  /* what is on the hub right now -> view, or null = no answer */
  function fresh() { return new Promise(function (ok) { var f = { at: Date.now(), go: function (v) { clearTimeout(t); ok(v); } }, t = setTimeout(function () { waits = waits.filter(function (x) { return x !== f; }); ok(null); }, 25000); waits.push(f); hub.look(); }); }
  function list() { return root.HoldenASL ? root.HoldenASL.load(GZ.page.list()) : Promise.reject(new Error('no list')); }
  function learn() { return list().then(function (a) { var v = view(); a.forEach(function (r) { if (v.links[r.node]) keep(r); }); return a; }); }
  function keep(r) { if (has(seat.pair, r.node)) return; var f = /\d{2,3}\.\d+/.exec(r.desc || ''), c = r.city.split(',')[0]; NAMES[r.node] = [c || r.call || 'Node ' + r.node, f ? f[0] : c ? r.call : ''].filter(Boolean).join(' '); }

  function fail(t, pair) { why = { t: t, at: Date.now(), pair: pair }; draw(); }
  function undo(nodes, where) { var p = view().pend; if (p && p.kind === 'link' && !maybe) maybe = { nodes: p.nodes, at: Date.now() }; undid = true; why = null; hub.unlink(nodes, where); }      // if this gets no answer either, the link before it may be on
  function link(nodes, h) {      // h = hours, if he named them
    var pair = nodes.every(function (n) { return has(seat.pair, n); }), my = ++turn, on = function () { return my === turn && live; }, was = view(), seen = was.at && was.net !== 'wait' ? was : null; check = nodes; why = null; if (pair) hub.forget(); draw();      // forget: an old "no" is no answer to this click
    function end(t) { check = null; if (t) fail(t, pair); else draw(); }
    function other(v) { var a = seen; seen = v; return !!a && (a.list.slice().sort().join() !== v.list.slice().sort().join() || (v.last ? v.last.at : 0) - (a.last ? a.last.at : 0) > 3000); }      // somebody linked or unlinked something since the click
    function clear(v) {      // may it still be asked for? Also right before it is sent
      if (!page.may()) { off(); return false; }
      if (!v) { end(root.navigator.onLine === false ? 'No internet. Nothing was linked.' : 'Can\u2019t reach your hub. Nothing was linked.'); return false; }
      if (page.talking()) { end('You were talking, so nothing was linked.'); return false; }
      var x = v.list.filter(function (n) { return !has(nodes, n); });
      if (v.busy || !v.ready || nodes.every(function (n) { return v.links[n]; }) || x.length) {      // the button's words for these come from the hub's own answer. Another pair has no button
        end(pair || (!v.busy && v.ready && !x.length) ? '' : v.busy ? 'Your hub is busy with another link. Nothing was linked.' : !v.ready ? (NO[v.why] || 'Your hub isn\u2019t ready') + '. Nothing was linked.' : join(x.map(name)) + (x.length > 1 ? ' are' : ' is') + ' on your hub, so nothing was linked. Use Link repeaters.'); return false;
      }
      if (other(v)) { end('Your hub\u2019s links just changed. Nothing was linked.'); return false; }
      return true;
    }
    fresh().then(function (v) {
      if (!on() || !clear(v)) return;
      if (!pair) { check = null; send(nodes.filter(function (n) { return !v.links[n]; }), 'hub', h); return; }
      return Promise.race([Promise.resolve().then(function () { return seat.check(on); }).catch(function () { return { s: 'unknown', why: 'silent', g: [], c: [], at: Date.now() }; }), new Promise(function (r) { setTimeout(r, 40000, null); })]).then(function (r) {
        if (!on()) return; if (!r) { end('AllStar is slow to answer. Nothing was linked.'); return; }
        return fresh().then(function (v) {      // the check can take a while, and the other one may have linked something meanwhile
          if (!on() || !clear(v)) return; var o = GZ.top(r, v);
          if (o && o.btn === 'link') { check = null; send(seat.need(v), 'pair', h); return; }
          end(!o || r.s === 'free' || r.s === 'unknown' ? 'Can\u2019t tell if they are linked already. Nothing was linked.' : r.s === 'hubs' ? 'Already linked through the hubs. Just talk.' : r.s === 'direct' ? 'Already linked to each other. Just talk.' : o.head + '. Nothing was linked.');
        });
      });
    });
  }
  function send(nodes, where, h) { undid = false; if (!hub.link(nodes, h || usual(view()), false, where)) fail('Your hub is busy. Nothing was linked.', where === 'pair'); }
  function stop(o) { turn++; if (check) { check = null; if (tell) { tell = null; page.say('Stopped. Nothing was linked.'); } draw(); } else undo(o.nodes, 'pair'); }

  /* one click on the button (n = its place in a double click, 0 = the keyboard) or in the menu */
  function click(n, menu) {
    var t = Date.now(), quick = t - lastClick < TWICE; lastClick = t; if (!live || !shown) return;
    if (!page.may()) { off(); return; }
    var was = shown.act; draw(); if ((shown.act === 'stop' ? n === 2 : quick || n > 1) || shown.act !== was || t - turned < FIRM) return;      // the second half of a double click, or the words changed under the mouse. Stop is the safe direction: it waits for nothing else
    if (page.talking()) { flash = t; if (menu) GZ.page.note(TALK); draw(); return; }
    flash = null; tell = menu && shown.act && shown.act !== 'card' ? { menu: true, un: shown.act === 'unlink' ? t : 0 } : null;
    if (tell && shown.act === 'link') GZ.page.note('Linking Grizzly + Corbett\u2026'); else if (menu && !shown.act) GZ.page.note('Grizzly + Corbett: ' + shown.line);
    act(shown);
  }
  function act(o) {
    if (o.act === 'link') link(seat.pair); else if (o.act === 'unlink') undo(o.nodes, 'pair'); else if (o.act === 'stop') stop(o); else if (o.act === 'card') page.card(); else draw();
  }

  /* the message box. true = it was one of ours. Anybody else: false, and the line goes where it always went */
  function cmd(raw) {
    var c = parse(raw); if (!c || !live || !page.may()) return false;
    if (c.bad) { page.say(USE[c.k]); return true; }
    if (c.k === 'links') { fresh().then(function (v) { if (live) page.say(all(v)); }); return true; }
    if (page.talking()) { page.say(TALK); return true; }
    if (!c.a) { go(c.k, seat.pair, c.h); return true; }
    list().catch(function () { return []; }).then(function (r) {
      var n = c.a.map(function (w) { return find(r, w, seat.pair, GZ.canLink); }); if (!live) return;
      if (!n[0] || !n[1] || n[0] === n[1]) { page.say(USE[c.k]); return; }
      r.forEach(function (x) { if (has(n, x.node)) keep(x); }); go(c.k, n, c.h);
    });
    return true;
  }
  function go(k, nodes, h) {
    var pair = nodes.every(function (n) { return has(seat.pair, n); }), what = nodes.map(name).join(' + '), o = shown, mine = function (n) { return has(nodes, n); };
    if (k === 'link') {
      if (check || (o && o.busy)) { page.say('Your hub is still working on the last one.'); return; }
      if (o && o.act === 'unlink' && !o.on) { page.say(o.line + ' Type .unlink first.'); return; }
      if (pair && o && !o.act && o.label === 'Wait') { page.say(o.line); return; }
      if (pair && o && (o.on || o.act === 'card')) { tell = {}; fresh().then(draw); return; }
      var hs = h || usual(view()); page.say('Linking ' + what + (hs ? ' for ' + hs + (hs > 1 ? ' hours' : ' hour') : ' until you unlink') + ', after a check for a loop.'); tell = pair ? {} : null; link(nodes, h); if (!pair) follow(nodes, what); return;
    }
    if (check && check.some(mine)) { clearInterval(watch); tell = {}; stop(o); return; }
    if (pair && o && (o.act === 'unlink' || o.act === 'stop')) { tell = { un: Date.now() }; undo(o.nodes, 'pair'); draw(); return; }
    fresh().then(function (v) {
      if (!live || !page.may()) return; if (page.talking()) { page.say(TALK); return; }
      var x = v ? nodes.filter(function (n) { return v.links[n] || (v.busy && has(v.job.nodes, n)); }) : nodes;
      if (!v) { page.say('Can\u2019t reach your hub. Nothing was changed.'); return; }
      if (!x.length) { page.say(what + (/ \+ /.test(what) ? ' are' : ' is') + ' not linked by your hub.' + (v.list.length ? ' ' + all(v) : '')); return; }
      tell = pair ? { un: Date.now() } : null; undo(x, pair ? 'pair' : 'hub'); if (!pair) follow(x, what, true);
    });
  }
  /* another pair than ours has no button: its own answer, from what the hub says about it */
  function follow(nodes, what, un) {
    clearInterval(watch); var t0 = Date.now(), t = watch = setInterval(function () {
      if (!live) { clearInterval(t); return; } var v = view(), j = v.job, on = nodes.every(function (n) { return v.links[n] && v.links[n].up && !v.links[n].going; }), any = nodes.some(function (n) { return v.links[n]; }), say = '';
      if (check) return;
      if (Date.now() - t0 > 90000) say = 'no answer. Type .links to see what is linked.';
      else if (v.pend || v.busy || v.net !== 'ok') return;
      else if (un && v.at < t0 && !v.note) return;
      else if (un) say = any ? v.note ? 'unlinking failed. Still linked.' : '' : 'unlinked.';
      else if (on) say = 'linked, ' + (v.open ? 'until you unlink' : left(v.ends - v.now)) + '.';
      else if (j && j.state === 'refused') say = (CAPS[j.code] || NO[j.code] || 'Your hub said no') + '. Not linked.';
      else if (why && why.at >= t0) say = why.t; else if (v.note) say = (NOTE[v.note.k] || 'That did not work') + '.'; else if (!any) say = 'not linked.';
      if (!say) return; clearInterval(t); tell = null; page.say(what + ': ' + say);
    }, 250);
  }
  function all(v) {
    if (!v) { var w = view(), o = now(); return maybe || (o.act === 'unlink' && !o.on) ? o.line : 'Can\u2019t reach your hub.' + (w.list.length ? ' On it at ' + clock(w.at) + ': ' + w.list.map(name).join(', ') + '.' : ''); }
    if (!v.list.length) return 'Nothing is linked on your hub.';
    var bk = v.list.filter(function (n) { return v.links[n].back; }), far = v.list.filter(function (n) { return !v.links[n].up && !v.links[n].back; }); return (bk.length ? 'On your hub: ' : v.list.length > 1 ? 'Linked: ' : 'Only this is on your hub: ') + v.list.map(name).join(' + ') + (v.open ? bk.length ? '' : ', until you unlink' : v.ends ? ', ' + left(v.ends - v.now) : '') + '.' + (bk.length ? ' Coming back: ' + join(bk.map(name)) + '.' : '') + (far.length ? ' Still reaching ' + join(far.map(name)) + '.' : '');
  }

  function off() { if (!live) return; live = false; who = ''; turn++; check = null; undid = false; clearInterval(watch); why = tell = maybe = flash = null; waits.forEach(function (f) { f.go(null); }); waits = []; seenList = ''; clearInterval(timer); hub.close(); draw(); }
  function tick() { if (!live) return; if (!page.may() || page.call() !== who) { look(); return; } if (!doc.hidden) draw(); }
  function look() {      // is he the one, and is he signed on
    if (!page) return; var ok = page.may();
    if (live && (!ok || page.call() !== who)) off();
    if (!ok || live) return;
    if (!seat) { seat = GZ.seat(changed, pace, function () { return !!check; }); hub = seat.hub; }
    who = page.call(); live = true; moved = Date.now(); hub.open(); clearInterval(timer); timer = setInterval(tick, 5000); draw();
  }
  function here() { var t = Date.now(), long = t - moved > IDLE; moved = t; if (long && live) hub.wake(); }
  ['pointermove', 'pointerdown', 'keydown'].forEach(function (k) { root.addEventListener(k, here, { capture: true, passive: true }); });
  doc.addEventListener('visibilitychange', function () { if (live && !doc.hidden) { hub.wake(); draw(); } });
  root.addEventListener('online', function () { if (live) hub.wake(); });
  root.dmrQuick = { look: look, off: off, cmd: cmd, may: function () { return live && page.may(); },
    use: function (p) {      // p = {may(), call(), talking(), say(text), card()}
      page = p; var was = GZ.page.held; GZ.page.held = function () { was.apply(this, arguments); if (live && !feeding) hub.look(); };      // the card or a question saw something new
      look(); } };
})(typeof window !== 'undefined' ? window : globalThis);
