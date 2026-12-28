/* patchboard.js (12-27, offline build, NOT live): the patch board, KJ7DTS only. One script for three places: the window in the PC app
   (dmr/desktop/patchwin.js), the page of its own behind "Pop out" (dmr/desktop/patch.html) and the page in the phone app's Find (below).
   - Linking is "Link repeaters" (grizlink.js): the same hub client, sign-in, check, reasons and words. There is no loop check in here: the hub judges.
     One tap = one request, never repeated by itself. Opening, closing and popping out send nothing.
   - Who talks, what happened and which nodes are up come from asl-board, a small read-only service. When it is missing those parts are not
     there, nothing says so, and linking works as always.
   - It never talks: no microphone, no push-to-talk. "Listen" only asks the app to change its channel, and says that.
   - Works with a hub that knows "until I unlink" and with the older one.
   Names come from outside, so everything goes in with textContent.
   Contract and samples: holden-dmrptt/server/patch-board-20261227 (not in this repo). */
(function (root) {
  'use strict';
  var ME = 'KJ7DTS', GRIZ = 551583, CORB = 27584, PRA = 47178, MOST = 4, HALF = 432e5;
  var KNOWN = [GRIZ, 27583, CORB, 27585, 27586, 27587, 27591, 27953, 2554];          // no hello line for these
  var RED = ['loop', 'doubt', 'keyed', 'off', 'restart', 'gone', 'lost'];
  var STATES = 'AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,PR Puerto Rico,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming'
    .split(',').map(function (x) { return [x.slice(0, 2), x.slice(3)]; });

  /* ==== no page needed for these: dmrptt/test/patchboard.test.mjs ==== */
  function has(a, x) { return a.indexOf(x) >= 0; }
  function str(v, n) { return String(v == null || typeof v === 'object' ? '' : v).replace(/[\x00-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n); }
  function join(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function whole(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n > 0; }
  function mmss(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function left(ms) { var m = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(m / 60); return (h ? h + ' h' : '') + (h && m % 60 ? ' ' : '') + (m % 60 || !h ? m % 60 + ' min' : '') + ' left'; }

  /* a node's name: Grizzly, Corbett, else its town. get(n) = its line in the public node list, or nothing */
  function town(city) { return str(String(city || '').split(',')[0], 28).replace(/\s+(?:[A-Z]{2}|\d{5})$/, ''); }
  function freq(r) { var m = /\d{2,4}\.\d+/.exec((r && r.desc) || ''); return m ? m[0] : ''; }
  function Names(get) {
    function base(n) { var r = get(n); return n === GRIZ ? 'Grizzly' : n === CORB ? 'Corbett' : n === PRA ? 'PRA' : (r && (town(r.city) || str(r.call, 12))) || 'Node ' + n; }
    return function (n, near) {      // near = the others it is named beside: two of the same town get their frequency
      var b = base(n), r = get(n), twice = ((b === 'Grizzly' || b === 'Corbett') && n !== GRIZ && n !== CORB) || (near || []).some(function (x) { return x !== n && base(x) === b; });
      return twice && n !== GRIZ && n !== CORB && r ? b + ' ' + (freq(r) || n) : b;
    };
  }
  function order(a) { return a.filter(function (n) { return n === GRIZ; }).concat(a.filter(function (n) { return n !== GRIZ; })); }      // Grizzly first: the hub drops the second repeater beside it otherwise
  function pairNew(nodes, on) { var all = nodes.concat(on); return has(all, GRIZ) && has(all, CORB) && (has(nodes, GRIZ) || has(nodes, CORB)); }      // these two need the look at AllStar's page first
  function canPick(n, canLink) { return n !== PRA && canLink(n); }
  function hello(nodes, get) {
    var n = nodes.length > 1 && nodes.filter(function (x) { return !has(KNOWN, x); })[0]; if (!n) return '';
    var r = get(n); return 'This puts ' + (nodes.length > 2 ? 'them all' : 'both groups') + ' on the air together. A hello to ' + ((r && str(r.call, 12)) || 'its owner') + ' first is good manners.';
  }

  /* the answer of asl-board, or null = as if it were not there */
  function clean(d) {
    if (!d || d.v !== 1 || !whole(d.now)) return null;
    function sec(x) { return whole(x) && x < 1e11 ? x : 0; } function part(x) { return x && typeof x === 'object' ? x : {}; } function nums(a) { return (Array.isArray(a) ? a : []).filter(whole).slice(0, 8); }
    var t = part(d.talk), n = part(d.nodes), e = part(d.events), l = part(t.last);
    return { now: d.now,
      talk: { ok: t.ok === true, keyed: (Array.isArray(t.keyed) ? t.keyed : []).filter(function (k) { return k && whole(k.node); }).slice(0, 4).map(function (k) { return { node: k.node, since: sec(k.since) }; }), last: whole(l.node) && sec(l.at) ? { node: l.node, at: l.at } : null },
      nodes: { ok: n.ok === true, list: (Array.isArray(n.list) ? n.list : []).filter(function (x) { return x && whole(x.node); }).slice(0, 8).map(function (x) { return { node: x.node, name: str(x.name, 24) || 'Node ' + x.node, up: x.up === true ? true : x.up === false ? false : null, since: sec(x.since) }; }) },
      events: { ok: e.ok === true, list: (Array.isArray(e.list) ? e.list : []).filter(function (x) { return x && whole(x.id) && sec(x.at) && typeof x.kind === 'string'; }).slice(0, 40).map(function (x) {
        return { id: x.id, at: x.at, kind: x.kind, nodes: nums(x.nodes), by: /^[A-Z0-9]{3,8}$/.test(x.by) ? x.by : '', why: /^[a-z]{1,20}$/.test(x.why) ? x.why : '', auto: x.auto === true }; }) } };
  }

  /* who talks. on = the linked nodes: a mark on any other one is old. s = the server's seconds now */
  function talk(b, on, name, s, clock) {
    if (!b || !b.talk.ok || !on.length) return null;
    var k = b.talk.keyed.filter(function (x) { return has(on, x.node); }), l = b.talk.last, who = k.map(function (x) { return x.node; }), n = who.map(function (x) { return name(x); });
    if (k.length > 1) return { who: who, line: join(n) + (k.length === 2 ? ' are both talking' : ' are talking'), sub: '' };
    if (k.length) return { who: who, line: n[0] + ' is talking' + (!k[0].since || s - k[0].since > 600 ? '' : ' ' + mmss(s - k[0].since)), sub: '' };      // no counter when nobody knows since when, and after 10 minutes: a mark can stick
    return { who: [], line: 'Quiet right now', sub: l ? 'Last: ' + name(l.node) + ', ' + clock(l.at) : '' };
  }

  /* ---- a drop that he has not seen. at = this device's clock in ms ---- */
  function when(ms, now, clock) { var d = new Date(ms); return (d.toDateString() === new Date(now).toDateString() ? 'at ' : 'on ' + d.toLocaleDateString('en-US', now - ms < 5184e5 ? { weekday: 'long' } : { month: 'short', day: 'numeric' }) + ' at ') + clock(ms); }
  function seen(d, mark) { return !!mark && d.at / 1000 <= mark.at + 3 && !(d.id && mark.id && d.id > mark.id); }
  /* v = the hub's view, events = asl-board's with `t` in ms or null, lost = what this page saw go by itself, mark = the last one he has seen */
  function dropOf(v, events, lost, mark) {
    var all = [], l = v.last;
    (events || []).some(function (e, i) {      // newest first: only the newest red one counts, and not when one of its nodes was linked again after it
      if (e.kind !== 'dropped' || !has(RED, e.why)) return false;
      if (!events.slice(0, i).some(function (x) { return x.kind === 'linked' && x.nodes.some(function (n) { return has(e.nodes, n); }); })) all.push({ nodes: e.nodes, at: e.t, why: e.why, id: e.id });
      return true;
    });
    if (l && has(RED, l.code)) all.push({ nodes: l.nodes, at: l.at, why: l.code, id: 0 });
    if (lost && !(events || []).some(function (e) { return e.t > lost.at - 12e4 && e.kind !== 'linked' && e.kind !== 'refused' && e.nodes.some(function (n) { return has(lost.nodes, n); }); })) all.push({ nodes: lost.nodes, at: lost.at, why: 'lost', id: 0 });
    all = all.filter(function (d) { return d.nodes.length && !d.nodes.every(function (n) { return v.links[n]; }); }).sort(function (a, b) { return Math.abs(a.at - b.at) < 5000 ? b.id - a.id : b.at - a.at; });
    return all[0] && !seen(all[0], mark) ? all[0] : null;
  }
  /* nodes that were linked in the last good answer and are not in this one. was = {up, at: when that was, last, what: how the hub's last end was then}, un = what he took off here (true = all)
     -> null or {nodes, at, seen, sure}. sure = two looks right after each other and no new word from the hub: the far side let go just now. Else nobody knows when or why */
  function what(l) { return l ? l.code + l.nodes.join() : ''; }
  function vanished(was, v, un) {
    if (!was || un === true) return null;
    var l = v.last, news = !!l && (l.at > was.last + 2500 || what(l) !== was.what), a = was.up.filter(function (n) { return !v.links[n] && !(news && has(l.nodes, n)) && !(un && has(un, n)); });
    return a.length ? { nodes: a, at: v.at, seen: was.at, sure: !news && v.at - was.at <= 3e4 } : null;      // 30 s: the hub is asked every 20 s at the slowest
  }
  /* the plain line for the ones that are not sure. Not when asl-board tells it, and for 12 hours at most */
  function goneWords(g, events, v, say, list) {
    var a = g ? g.nodes.filter(function (n) { return !v.links[n] && !(events || []).some(function (e) { return e.t > g.seen - 5000 && e.kind !== 'linked' && e.kind !== 'refused' && has(e.nodes, n); }); }) : [];
    return a.length && v.now - g.at < HALF ? list(a) + (a.length > 1 ? ' are' : ' is') + ' no longer linked. Last seen linked ' + when(g.seen, v.now, say.clock) + '.' : '';
  }
  /* for how many hours a dropped one is plugged back in. What is linked keeps its end (the hub never makes it shorter); else as near to the old end as the hub's choices come; else `other`.
     old = {nodes, ends, open} of when it was linked. term() says it on the button */
  function backFor(v, say, old, nodes, other) {
    var c = say.choices(v).filter(Boolean), r = old && old.ends - v.now;
    if (v.list.length && (v.open || v.ends)) return v.open ? 0 : c[0];
    if (!old || !nodes.some(function (n) { return has(old.nodes, n); }) || (old.open ? !v.keeps : !old.ends)) return other;
    return old.open ? 0 : c.reduce(function (a, b) { return Math.abs(b * 36e5 - r) < Math.abs(a * 36e5 - r) ? b : a; });
  }
  function term(v, say, h) { return !h || v.open ? 'until you unlink' : v.list.length && v.ends > v.now + h * 36e5 ? 'until ' + say.clock(v.ends) : 'for ' + say.hrs(h); }
  function dropWords(d, say, list, now) {
    return d.why === 'lost' ? list(d.nodes) + ' dropped off ' + when(d.at, now, say.clock) + '. The other side let go or the connection broke.' : say.LAST[d.why] + (list(d.nodes) || 'its links') + ' ' + when(d.at, now, say.clock) + '.';
  }

  /* ---- the one sentence in the middle. o = {v, say, list(nodes) -> names, drop, gone: the words for what is only gone, had: {nodes, at}, picked, check: nodes, why, hush: a note he has put away}
     -> {m: what it is about, head, sub, tone: ok | plain | work | warn | bad} ---- */
  function middle(o) {
    var v = o.v, S = o.say, p = v.pend, j = v.job, list = o.list, now = v.now, picked = o.picked || [];
    function out(m, head, tone, sub) { return { m: m, head: head, sub: sub || '', tone: tone }; }
    var on = v.list.filter(function (n) { return !v.links[n].going; }), up = on.filter(function (n) { return v.links[n].up; }), back = on.filter(function (n) { return v.links[n].back; });
    function linked() {      // what is on the air together now
      if (!up.length) return ''; if (up.length < 2) return 'Only ' + list(up) + ' is linked. Add another to join them.';
      return list(up) + ' are linked' + (v.open ? ' until you unlink' : v.ends ? ' until ' + S.clock(v.ends) : '') + '.';
    }
    function ended() {      // no fault, so not red: the time, the quiet minutes, or the other person
      var l = v.last; if (!l || now - l.at > HALF || l.at < v.newest) return '';
      return l.code === 'quiet' ? S.LAST.quiet + ' ' + when(l.at, now, S.clock) + '.' : l.code === 'time' ? S.LAST.time + (list(l.nodes) || 'its links') + ' ' + when(l.at, now, S.clock) + '.' : l.code === 'user' && l.by ? l.by + ' unlinked ' + (list(l.nodes) || 'its links') + ' ' + when(l.at, now, S.clock) + '.' : '';
    }
    if (p && p.kind === 'unlink') return p.lost ? out('doubt', 'Not sure it unlinked.', 'warn', 'Your hub didn’t answer. The board is asking again.') : out('unlink', 'Unlinking…', 'work', p.slow ? 'Your hub is slow to answer.' : '');
    if (p) return p.lost ? out('doubt', p.kind === 'link' ? 'Not sure it linked.' : 'Not sure the time was changed.', 'warn', 'Your hub didn’t answer. The board is asking again.') : out('ask', 'Asking your hub…', 'work', p.slow ? 'Your hub is slow to answer.' : '');
    if (o.check) return out('check', 'Checking ' + list(o.check) + ' for a loop…', 'work');
    if (v.net !== 'ok') {
      var was = o.had && o.had.nodes.length && v.net !== 'denied' ? 'At ' + S.clock(o.had.at) + ' ' + list(o.had.nodes) + (o.had.nodes.length > 1 ? ' were' : ' was') + ' linked.' : '';
      return v.net === 'wait' || v.net === 'old' ? out('wait', S.AWAY[v.net][0], 'work', was) : v.net === 'lost' ? out('away', 'Can’t reach your link hub.', 'bad', was) : v.net === 'denied' ? out('denied', 'This sign-in can’t use the hub.', 'warn') : out('away', S.AWAY[v.net][0] + '.', v.net === 'nosignal' ? 'bad' : 'warn', was);
    }
    if (v.busy && j) return j.by ? out('check', j.by + ' is linking ' + list(j.nodes) + '…', 'work') : j.state === 'checking' ? out('check', 'Checking ' + list(j.nodes) + ' for a loop…', 'work') : out('link', 'Linking ' + list(j.nodes) + '…', 'work');
    var no = o.why || (v.note && v.note !== o.hush && v.note.where === 'board' && S.NOTE[v.note.k]) || (j && j.state === 'refused' && j.code && !j.by && (S.REFUSE[j.code] || 'Your hub said no. Nothing was linked.')), d = o.drop && dropWords(o.drop, S, list, now);
    if (no) return out('refused', no, d ? 'bad' : 'warn', d || (up.length > 1 ? linked() : ''));
    if (d) return out('drop', d, 'bad', linked() || (v.ready || o.drop.why === 'off' ? '' : 'Your link hub: ' + (S.DOWN[v.why] || S.DOWN[''])[0] + '.'));
    if (!v.ready) return out('down', 'Your link hub: ' + (S.DOWN[v.why] || S.DOWN[''])[0] + '.', 'warn', linked());
    if (v.list.length && !on.length) return out('unlink', 'Unlinking…', 'work');
    if (back.length === 1 && v.onair && v.onair.from <= now) return out('back', S.net(v, list(back)), 'plain', up.length > 1 ? linked() : '');      // no fault
    if (back.length) {
      var t = Math.min.apply(null, back.map(function (n) { return v.links[n].next; })), it = back.length > 1 ? 'them' : 'it';
      return out('back', list(back) + ' dropped off. Your hub ' + (t > now ? 'tries again at ' + S.clock(t) + '.' : 'is linking ' + it + ' again now.'), 'warn', up.length > 1 ? linked() : '');
    }
    if (on.length > up.length) return out('link', 'Still reaching ' + list(on.filter(function (n) { return !v.links[n].up; })) + '…', 'work', up.length > 1 ? linked() : '');
    if (up.length) return out(up.length > 1 ? 'on' : 'one', linked(), up.length > 1 ? 'ok' : 'warn', picked.length ? list(picked) + ': not linked yet.' : [ended(), o.gone, up.length > 1 && S.net(v)].filter(Boolean).join(' '));
    if (picked.length) return out('picked', list(picked) + ': not linked yet.', 'plain', picked.length > 1 ? '' : 'Plug in another to join them.');
    var e = ended(); return out('idle', 'Nothing is linked.' + (e ? ' ' + e : ''), 'plain', o.gone);
  }

  /* ---- "What happened lately" ---- */
  var NOT = { joined: 'already joined another way', loop: 'audio loop there', doubt: 'possible loop', keyed: 'both sides were on the air at once', toobig: 'too many nodes there to check for a loop', pause: 'your hub was waiting after the last try', unknown: 'not every node could be read', net: 'a net was on', tuned: 'your node can’t do both', badnode: 'that number can’t be linked',
    blocked: 'on your do-not-link list', full: 'your hub was full', cap: 'too many links in 10 minutes', off: 'your hub was switched off', asterisk: 'your node wasn’t running', unregistered: 'AllStar didn’t see your node', noanswer: 'a node didn’t answer', starting: 'your hub was starting up' };
  function eventWords(e, say, list) {
    var n = list(e.nodes) || 'its links', who = e.by === ME ? 'You' : e.by;      // '' = nobody knows who
    if (e.kind === 'linked') return e.auto ? n + (e.nodes.length > 1 ? ' are' : ' is') + ' linked again.' : who ? who + ' linked ' + n + '.' : 'Linked: ' + n + '.';
    if (e.kind === 'refused') return n + (!who || who === 'You' ? '' : ', asked by ' + who) + '. Not linked: ' + (NOT[e.why] || 'your hub said no') + '.';
    if (e.kind === 'unlinked') return who ? who + ' unlinked ' + n + '.' : 'Unlinked: ' + n + '.';
    if (e.kind === 'time') return say.LAST.time + n + '.';
    if (e.kind === 'back') return n + ' dropped off. Your hub tries again by itself.';
    if (e.kind === 'dropped') return e.why === 'lost' ? n + ' dropped off. The other side let go or the connection broke.' : e.why === 'quiet' ? say.LAST.quiet + ': ' + n + '.' : say.LAST[e.why] ? say.LAST[e.why] + n + '.' : n + ' dropped off.';
    return '';      // a kind this page does not know yet
  }
  function nodeWords(x, ok, clock) { return !ok ? 'Can’t tell right now' : x.up === true ? 'Up' : x.up === false ? 'Not signed in to AllStar' + (x.since ? ' since ' + clock(x.since) : '') : 'Not known'; }

  /* ---- finding one: a whole state by its name, else the app's own search ---- */
  function state(q) { q = String(q || '').trim().toLowerCase(); return STATES.filter(function (s) { return s[1].toLowerCase() === q || (q.length === 2 && s[0].toLowerCase() === q); })[0]; }
  function search(rows, q, find) {
    var s = state(q), re = s && new RegExp('(^|[\\s,.(/-])(' + s[0] + '|' + s[1] + ')([\\s,.)/-]|$)', 'i'), l;
    if (!s) return find(rows, q, false);
    l = rows.filter(function (r) { return re.test(r.city) && freq(r); }).sort(function (a, b) { return a.city.toLowerCase() < b.city.toLowerCase() ? -1 : a.city.toLowerCase() > b.city.toLowerCase() ? 1 : a.node - b.node; });
    return { rows: l, total: l.length };          // by town, all of them: the shelf shows 40 and more on a tap
  }

  var pure = { str: str, Names: Names, order: order, pairNew: pairNew, canPick: canPick, hello: hello, clean: clean, talk: talk, seen: seen, dropOf: dropOf, vanished: vanished, what: what, goneWords: goneWords, backFor: backFor, term: term, dropWords: dropWords, middle: middle, eventWords: eventWords, nodeWords: nodeWords, search: search, state: state, town: town, left: left, RED: RED };
  if (typeof module === 'object' && module && module.exports) { module.exports = pure; return; }
  if (!root.document) return;

  /* ==== on the page ==== */
  var doc = root.document, GZ = root.HoldenGriz, A = root.HoldenASL, SEEN = 'hdmr_patch_seen', STARS = 'hdmr_patch_stars', PING = 'hdmr_patch_look', LIST = '/dmrptt/asldir.txt?v=20261223';
  var MEMO = { was: null, lost: null, gone: null, term: null, had: null, off: false, un: null }, ROWS = {}, all = null, live = null;      // MEMO outlives a closed board: what it saw last, so a drop in between is still told
  function able() { return !!(GZ && GZ.seat && GZ.say && GZ.page && A); }          // an older grizlink.js in a cache: no board, no half of one
  function row(n) { return ROWS[n]; }
  var name = Names(row);
  function read(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
  function keep(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full, or a private window */ } }
  function mark() { var m = read(SEEN); return m && m.at > 0 ? { id: +m.id || 0, at: +m.at } : null; }
  function stars() { var s = read(STARS); return (Array.isArray(s) ? s : [GRIZ, CORB, 559390, 27953, 27587]).filter(whole).slice(0, 30); }

  function h(t, a) {      // h('button.b', {on: click, k: 'the key that keeps the focus', ...attributes}, children). Text only, never HTML
    var c = t.split('.'), e = doc.createElement(c.shift()), k; if (c.length) e.className = c.join(' '); if (e.tagName === 'BUTTON') e.type = 'button';
    for (k in a || {}) { if (a[k] == null || a[k] === false) continue; if (k === 'on') e.onclick = a[k]; else if (k === 'k') e.dataset.k = a[k]; else e.setAttribute(k, a[k] === true ? '' : a[k]); }
    (function add(x) { if (Array.isArray(x)) x.forEach(add); else if (x != null && x !== false && x !== '') e.appendChild(typeof x === 'object' ? x : doc.createTextNode(String(x))); })([].slice.call(arguments, 2)); return e;
  }
  function focus(e) { if (e) try { e.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } }
  function put(e, t) { if (e && e.textContent !== t) e.textContent = t; }
  /* new contents only when they differ, and the focus stays on the same button */
  function fill(host, key, kids) {
    if (host.key === key) return false; host.key = key;
    var was = labels(host), f = doc.activeElement, k = host.contains(f) && f !== host && (f.dataset.k || '-'); host.textContent = ''; kids().forEach(function (x) { if (x) host.appendChild(x); });
    if (k) { var e = host.querySelector('[data-k="' + k + '"]'); focus(e && !e.disabled ? e : live && live.home()); }
    if (labels(host) !== was) host.turned = Date.now();      // other buttons under the finger: see the guard in build()
    return true;
  }
  function labels(host) { return [].map.call(host.querySelectorAll('button'), function (b) { return b.textContent; }).join('|'); }

  var styled = false;
  function style() {
    if (styled) return; styled = true; var s = doc.createElement('style'); s.textContent = [
      '.pb{position:relative;display:flex;flex-direction:column;min-height:0;min-width:0;height:100%;background:var(--pbg);color:var(--ptx);line-height:1.35;text-align:left;user-select:text}.pb *{box-sizing:border-box}.pb [hidden]{display:none!important}.pb p,.pb ul,.pb h2,.pb h3{margin:0;padding:0}.pb ul{list-style:none}.pb h2:focus{outline:none}',
      '.pb .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
      /* the host page's own colors, by its own names, so its night is this board's night */
      '.pb[data-look=pc]{--pbg:var(--face);--pan:var(--face);--pap:var(--paper);--ptx:var(--ink);--pmu:var(--hint);--pli:var(--shadow);--psk:var(--hdrfg);--pok:var(--okfg);--pam:var(--amber);--prd:var(--red);--pgo:var(--green);--pgt:#fff;--r:0;--tap:30px;--f:14px;font-size:14px}',
      '.pb[data-look=phone]{--pbg:var(--bg);--pan:var(--panel);--pap:var(--bg);--ptx:var(--tx);--pmu:var(--mut);--pli:var(--bd2,var(--bd));--psk:var(--sky);--pok:var(--green);--pam:var(--amber);--prd:var(--redfill);--pgo:var(--green);--pgt:var(--bg);--r:12px;--tap:48px;--f:16px;font-size:17px}',
      '.pb button,.pb input{font:inherit;color:inherit}.pb button{cursor:pointer;touch-action:manipulation;min-width:0;margin:0}.pb[data-look=pc] button{cursor:default;text-shadow:none}.pb button:focus-visible,.pb input:focus-visible,.pb label:focus-within{outline:2px solid var(--psk);outline-offset:2px}.pb[data-look=phone] button:focus-visible{outline-width:3px}',
      '.pb .k{min-height:var(--tap);padding:3px 12px;border:2px solid;font-weight:bold;font-size:var(--f);line-height:1.2;color:var(--ptx);background:var(--pan)}.pb[data-look=pc] .k{border-color:var(--hi) var(--dark) var(--dark) var(--hi)}.pb[data-look=pc] .k:active{border-color:var(--dark) var(--hi) var(--hi) var(--dark)}.pb[data-look=phone] .k{border-color:var(--pli);border-radius:var(--r);background:var(--panel2)}',
      '.pb .k:disabled{color:var(--pmu);border-style:dashed}.pb .k.go:not(:disabled){background:var(--pgo);color:var(--pgt)}.pb .k.un{background:var(--prd);color:#fff}.pb[data-look=phone] .k.go:not(:disabled){border-color:var(--pgo)}.pb[data-look=phone] .k.un{border-color:var(--prd)}',
      '.pb-main{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:8px}.pb-cols{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-items:start}',
      '.pb .card{min-width:0;border:2px solid;background:var(--pan)}.pb[data-look=pc] .card{border-color:var(--hi) var(--dark) var(--dark) var(--hi)}.pb[data-look=phone] .card{border:1px solid var(--bd);border-radius:14px;padding:12px 14px}.pb .card>h2{font-size:var(--f);font-weight:bold}.pb[data-look=pc] .card>h2{padding:3px 8px;color:#fff;background:linear-gradient(90deg,var(--title1),var(--title2))}.pb[data-look=phone] .card>h2{font-size:19px}.pb[data-look=pc] .card>.in{padding:6px 8px 8px}',
      /* the board */
      '.pb-stage{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:46px 16px;padding:10px;border:2px solid var(--pli);border-radius:var(--r);background:radial-gradient(circle,var(--pli) 1px,transparent 1.4px) 0 0/14px 14px}.pb-art{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}',
      '.pb .slot{position:relative;min-width:0;display:flex;flex-direction:column;gap:5px;padding:7px 8px 26px;border:2px solid var(--pli);border-radius:var(--r);background:var(--pan)}.pb .slot.low{padding:26px 8px 7px}.pb[data-look=pc] .slot{border-color:var(--hi) var(--dark) var(--dark) var(--hi)}',
      '.pb .slot .nm{display:block;padding:3px 7px;background:var(--pap)}.pb[data-look=pc] .slot .nm{border:1px solid;border-color:var(--dark) var(--hi) var(--hi) var(--dark)}.pb[data-look=phone] .slot .nm{padding:0;background:none}.pb .slot .nm b{display:block;font-size:18px;line-height:1.2;overflow-wrap:anywhere}.pb .slot .nm span{display:block;font-size:14px;color:var(--pmu);overflow-wrap:anywhere}',
      '.pb .tag{align-self:flex-start;padding:1px 7px;border:1px solid currentColor;font-size:14px;font-weight:bold;color:var(--pmu)}.pb .slot[data-st=up] .tag{color:var(--pok)}.pb .slot[data-st=up]{outline:2px solid var(--pok)}.pb .slot[data-st=work] .tag{color:var(--psk)}.pb .slot[data-st=back]{outline:2px dashed var(--pam)}.pb .slot[data-st=drop]{outline:3px solid var(--prd)}.pb .slot[data-st=drop] .tag{background:var(--prd);border-color:var(--prd);color:#fff}.pb .slot[data-t=from]{outline-width:4px}.pb .slot[data-t=from] .tag{background:var(--pgo);border-color:var(--pgo);color:var(--pgt)}',
      '.pb .by{font-size:14px;color:var(--pmu)}.pb .lk{align-self:flex-start;min-height:var(--tap);padding:2px 0;border:0;background:none;color:var(--psk);font-size:14px;font-weight:bold;text-align:left;text-decoration:underline;text-underline-offset:3px;line-height:1.25}.pb p.lk{display:flex;align-items:center;color:var(--pmu);font-weight:normal;text-decoration:none}.pb .far{font-size:14px;overflow-wrap:anywhere}.pb .far li{padding:2px 0;border-top:1px solid var(--pli)}.pb .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:auto}',
      '.pb .slot.none{padding:0;border-style:dashed;border-color:var(--pli);background:none;box-shadow:none}.pb .slot.none button{flex:1;min-height:92px;width:100%;padding:8px;border:0;background:none;color:var(--psk);font-weight:bold}.pb .slot.none button:disabled{color:var(--pmu)}',
      '.pb-hub{grid-column:1/-1;justify-self:center;width:90%;min-width:0;padding:16px 14px;text-align:center;border:2px solid var(--pli);border-radius:var(--r);background:var(--pan)}.pb[data-look=pc] .pb-hub{border-color:var(--hi) var(--dark) var(--dark) var(--hi)}.pb-hub h2{font-size:21px;line-height:1.2;overflow-wrap:anywhere}.pb-hub h2,.pb-hub>p{text-wrap:balance}.pb-hub>p{margin-top:5px}.pb-hub .hi{font-size:var(--f);color:var(--pmu)}',
      '.pb-hub[data-tone=ok]{outline:2px solid var(--pok)}.pb-hub[data-tone=ok] h2{color:var(--pok)}.pb-hub[data-tone=work]{outline:2px solid var(--psk)}.pb-hub[data-tone=warn]{outline:3px solid var(--pam)}.pb-hub[data-tone=bad]{background:var(--prd);color:#fff;outline:3px solid var(--prd);border-color:#fff}.pb-hub[data-tone=bad] .hi{color:#fff}.pb-hub[data-tone=bad] button:focus-visible{outline-color:#fff}',
      '.pb .air{margin-top:8px;padding:5px 10px;background:var(--pap);color:var(--ptx)}.pb .air b{display:block;font-size:17px}.pb .air.live b{color:var(--pok)}.pb .air span{font-size:14px;color:var(--pmu)}.pb .two{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px}',
      '.pb fieldset{margin:10px 0 0;padding:0;border:0;min-width:0}.pb legend{margin:0 auto 5px;padding:0;font-size:var(--f);color:var(--pmu)}.pb .hrs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;max-width:460px;margin:0 auto}.pb .hrs.three{grid-template-columns:repeat(3,minmax(0,1fr))}.pb .hrs label,.pb .hrs button{position:relative;display:grid;place-items:center;min-height:max(34px,var(--tap));margin:0;padding:2px 3px;border:2px solid var(--pli);border-radius:var(--r);background:none;font-size:var(--f);font-weight:bold;line-height:1.1;text-align:center;cursor:inherit}.pb .hrs input{position:absolute;inset:0;width:100%;height:100%;min-height:0;margin:0;opacity:0}.pb .hrs label.on{background:var(--psk);border-color:var(--psk);color:var(--pbg)}',
      '.pb .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.pb-quick{padding:8px 2px 0}.pb-quick p,.pb .hint{font-size:var(--f);color:var(--pmu)}',
      /* cords: one color of the page, turned a little for each of the four */
      '.pb-art circle{fill:var(--pap);stroke:var(--pli);stroke-width:4}.pb-art circle.up{stroke:var(--pok)}.pb-art path{fill:none;stroke-linecap:round}.pb-art .sh{stroke:var(--pbg);stroke-width:10}.pb-art .jk{stroke:var(--psk);stroke-width:6}.pb-art .fl{stroke:var(--pbg);stroke-width:3;stroke-dasharray:1 13;opacity:0}.pb-art rect{fill:var(--psk);stroke:var(--pbg);stroke-width:1}.pb-art .c1{filter:hue-rotate(65deg)}.pb-art .c2{filter:hue-rotate(115deg)}.pb-art .c3{filter:hue-rotate(-65deg)}.pb-art .drop{filter:none}.pb-art .drop .jk{stroke:var(--prd)}.pb-art .drop rect{fill:var(--prd)}',
      '.pb-art .from .fl,.pb-art .to .fl{opacity:1;animation:pbrun .9s linear infinite}.pb-art .to .fl{animation-direction:reverse}@keyframes pbrun{from{stroke-dashoffset:42}to{stroke-dashoffset:0}}@media (prefers-reduced-motion:reduce){.pb-art .fl{animation:none!important}}',
      /* lists */
      '.pb .ls{font-size:var(--f)}.pb .ls>li{display:flex;gap:10px;align-items:baseline;padding:6px 2px;border-top:1px solid var(--pli)}.pb .ls>li:first-child{border-top:0}.pb .ls time{flex:0 0 76px;font-size:14px;color:var(--pmu)}.pb .ls span{flex:1 1 0;min-width:0;overflow-wrap:anywhere}.pb .ls li.bad span{font-weight:bold}.pb .ls li.bad time::before{content:"";display:inline-block;width:9px;height:9px;margin-right:5px;background:var(--prd)}.pb .ls .st{text-align:right;color:var(--pmu)}.pb .ls .st.y{font-weight:bold;color:var(--pok)}.pb .ls .st.n{font-weight:bold;color:var(--ptx)}.pb .ls .st.n::before{content:"";display:inline-block;width:9px;height:9px;margin-right:5px;background:var(--prd)}',
      '.pb .rw{display:flex;align-items:stretch;border-top:1px solid var(--pli)}.pb .rw .pl{flex:1 1 0;min-height:max(40px,var(--tap));padding:5px 4px;border:0;background:none;text-align:left}.pb .rw b{display:block;color:var(--psk);overflow-wrap:anywhere}.pb .rw .pl span{display:block;font-size:14px;color:var(--pmu);overflow-wrap:anywhere}.pb .rw .pl[aria-disabled=true] b{color:var(--pmu)}.pb .rw .s{flex:0 0 44px;border:0;background:none;font-size:22px;line-height:1;padding:0;color:var(--pmu)}.pb .rw .s[aria-pressed=true]{color:var(--psk)}@media (hover:hover){.pb .rw .pl:not([aria-disabled=true]):hover{background:var(--pap)}}',
      '.pb-find label{display:block;margin:0;font-size:var(--f);color:var(--pmu)}.pb .pb-find input{display:block;width:100%;min-height:max(32px,var(--tap));margin:4px 0 0;padding:4px 8px;border:2px solid var(--pli);border-radius:var(--r);background:var(--pap);font-size:max(16px,var(--f));user-select:text}.pb[data-look=pc] .pb-find input{border-color:var(--dark) var(--hi) var(--hi) var(--dark)}.pb-find h3{margin:12px 0 4px!important;font-size:var(--f)}.pb-find .hint{margin-top:8px}',
      '.pb-sheet{position:absolute;inset:0 0 auto 0;z-index:3;overflow-y:auto;overscroll-behavior:contain;background:var(--pbg);padding:8px}.pb-sheet .hd{display:flex;align-items:center;gap:10px;margin-bottom:8px}.pb-sheet .hd h2{flex:1;font-size:19px}.pb[data-look=phone] .pb-sheet{padding:12px 16px 24px}',
      /* Link and Unlink: always in reach */
      '.pb-bar{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:6px 8px;border-top:2px solid var(--pli);background:var(--pan);z-index:4}.pb-bar .w{flex:1 1 0;min-width:0;font-weight:bold;overflow-wrap:anywhere}.pb-bar .w small{display:block;font-size:14px;font-weight:normal;color:var(--pmu)}.pb-bar .k{min-height:max(36px,var(--tap));font-size:max(15px,var(--f));padding:3px 16px}.pb-bar .full{flex:1 1 0}.pb-bar.bad{background:var(--prd);color:#fff}.pb-bar.bad small{color:#fff}.pb-bar.bad .k{background:var(--pbg);color:var(--ptx);border-color:var(--pbg)}.pb-bar.bad button:focus-visible{outline-color:#fff}',
      '.pb-toast{position:absolute;left:12px;right:12px;bottom:64px;z-index:5;width:fit-content;max-width:460px;margin:0 auto;padding:9px 14px;background:var(--ptx);color:var(--pbg);font-weight:bold;text-align:center;pointer-events:none}.pb-toast:empty{display:none}',
      /* wide: the shelf on the left, the lists on the right */
      '.pb[data-w=l] .pb-cols{grid-template-columns:270px minmax(0,1fr) 270px}.pb[data-w=l][data-side=no] .pb-cols{grid-template-columns:270px minmax(0,1fr)}.pb[data-w=l] .pb-shelf{position:sticky;top:0;max-height:var(--mh,none);overflow-y:auto}.pb[data-w=m] .pb-side,.pb[data-w=l] .pb-side{display:grid;gap:10px}.pb[data-w=m] .pb-side{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:start}.pb .pb-side{display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}',
      /* the phone: the middle first, then a row for each repeater. The cords run down the left side */
      '.pb[data-look=phone] .pb-main{padding:10px 8px 18px}.pb[data-look=phone] .pb-cols{max-width:576px;margin:0 auto;gap:14px}.pb[data-look=phone] .pb-quick{padding:8px 10px 0}.pb[data-look=phone] .pb-side{padding:0 8px}.pb[data-look=phone] .pb-stage{grid-template-columns:minmax(0,1fr);gap:12px;border-color:var(--bd);border-radius:14px}.pb[data-look=phone] .pb-hub{order:-1;width:100%;margin-bottom:16px;padding:18px 14px}.pb[data-look=phone] .pb-hub h2{font-size:23px}.pb[data-look=phone] .slot,.pb[data-look=phone] .slot.low{margin-left:50px;padding:10px 12px}.pb[data-look=phone] .slot.none{padding:0}.pb[data-look=phone] .slot.none button{min-height:60px}.pb[data-look=phone] .slot .nm b{font-size:20px}.pb[data-look=phone] .slot .nm span,.pb[data-look=phone] .by,.pb[data-look=phone] .lk,.pb[data-look=phone] .tag{font-size:15px}.pb[data-look=phone] .tag{border-radius:5px}.pb[data-look=phone] .rw .pl{min-height:58px}.pb[data-look=phone] .rw .s{flex-basis:48px;font-size:24px}.pb[data-look=phone] .air{border-radius:10px}.pb[data-look=phone] .air b{font-size:19px}.pb[data-look=phone] .pb-bar{padding:10px 16px calc(10px + var(--sab,0px))}.pb[data-look=phone] .pb-bar .k{min-height:54px;font-size:18px}.pb[data-look=phone] .pb-toast{border-radius:10px;bottom:90px}',
      '.pb[data-look=phone] .hrs{grid-template-columns:repeat(3,minmax(0,1fr))}.pb[data-look=phone] .hrs [data-u]{grid-column:1/-1}',
      '#patch{position:fixed;left:0;right:0;top:0;bottom:0;z-index:44;background:var(--bg);display:flex;flex-direction:column}#patch[hidden]{display:none}#patch .fdhd{margin-bottom:0}#patch .pb{flex:1 1 auto;height:auto}#patch .gzback{flex:none;width:48px;height:48px;margin-left:-10px;border:0;background:none;color:var(--sky);font-size:36px;font-weight:700;line-height:1;padding:0 0 4px}.la body.desk #patch{left:var(--fl);right:var(--fr);top:var(--hdrh,66px);z-index:15}'
    ].join('\n'); doc.head.appendChild(s);
  }

  /* host = an empty element with a height. opts = {look: 'pc' | 'phone', alone: a page of its own, listen(node) or null, leave() = not his any more, or null} */
  function mount(host, opts) {
    if (!able()) return null; if (live) live.close(); style(); opts = opts || {};
    var say = GZ.say, phone = opts.look === 'phone', B = { d: null, ev: null, top: -1, at: 0, skew: 0, miss: 0, busy: false, t: 0, ctl: null };
    var S = { slot: [0, 0, 0, 0], up: [], lim: 40, hours: null, more: false, sheet: false, told: false, target: -1, q: '', why: null, hush: null, check: null, reach: {}, m: null, drop: null, all: false, ping: '', me: !opts.alone, no: false };
    var box, E = {}, turn = 0, actAt = 0, tickT, typeT, sayT, waits = [], on = true, cords = [], raf = 0, ro, still = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    var seat = GZ.seat(changed, undefined, function () { return !!S.check; }), hub = seat.hub;

    /* ---- what is known ---- */
    function view() { return hub.view(); }
    function board() { return S.slot.filter(Boolean); }
    function near() { return board().concat(view().list, S.drop ? S.drop.nodes : []); }
    function nm(n) { return name(n, near()); }
    function list(a) { var x = near().concat(a); return join(order(a).map(function (n) { return name(n, x); })); }
    function picked(v) { return S.slot.filter(function (n) { return n && !v.links[n] && !(S.drop && has(S.drop.nodes, n)); }); }
    function dropped(v) { return S.drop ? S.drop.nodes.filter(function (n) { return !v.links[n]; }) : []; }
    function canBack(v) { return dropped(v).filter(function (n) { return canPick(n, GZ.canLink); }); }          // PRA, linked by somebody else, is not for this board to link
    function events() { return B.ev ? B.ev.map(function (e) { var o = {}; for (var k in e) o[k] = e[k]; o.t = e.at * 1000 - B.skew; return o; }) : null; }
    function clockS(s) { return say.clock(s * 1000 - B.skew); }          // the server's seconds, on this device's clock
    function upNow(v) { return v.net === 'ok' ? v.list.filter(function (n) { return v.links[n].up && !v.links[n].going; }) : []; }
    function working(v) { return !!(v.pend || v.busy || S.check); }
    function hoursOf(v) { return S.hours !== null && has(say.choices(v), S.hours) ? S.hours : say.usual(v); }
    function hoursBack(v, a) { return backFor(v, say, MEMO.term, a, hoursOf(v)); }

    function changed() {      // the hub answered, or didn't, or something was sent
      if (!on) return; var v = view(), a, w;
      if (v.net === 'denied' && opts.alone && opts.other && !S.told) { S.told = true; opts.other(); }
      if (v.net === 'ok') {
        if (opts.alone && v.you && v.you !== ME) { only(); return; }
        if (v.you === ME) S.me = true;
        if (!S.me) return;
        if (!v.busy && !v.pend) {      // a drop the hub has no word for: a node that was linked is only gone
          a = vanished(MEMO.was, v, MEMO.un); if (a) MEMO[a.sure ? 'lost' : 'gone'] = a;
          if (MEMO.lost && (MEMO.lost.nodes.every(function (n) { return v.links[n]; }) || (v.last && v.last.at > MEMO.lost.at + 2500))) MEMO.lost = null;
          if (MEMO.gone && MEMO.gone.nodes.every(function (n) { return v.links[n]; })) MEMO.gone = null;
          MEMO.un = null; MEMO.was = { up: upNow(v), at: v.at, last: v.last ? v.last.at : 0, what: what(v.last) }; if (MEMO.was.up.length) MEMO.term = { nodes: MEMO.was.up, ends: v.ends, open: v.open };
        }
        MEMO.had = { nodes: upNow(v), at: v.at };
        if (B.ev && !B.d) B.ev = B.ev.filter(function (e) { return e.kind !== 'dropped' || !e.nodes.every(function (n) { return v.links[n] && v.links[n].up; }); });      // nobody tells any more that they were linked again: that drop is over
        feeding = true; seat.saw(v); feeding = false;
        a = v.list.join() + v.busy; if (a !== S.ping) { if (S.ping) keep(PING, Date.now()); S.ping = a; }      // another board in this browser looks at once
        if (!B.busy) { if (!B.at) ask(); else if (B.due - Date.now() > pace()) plan(); }      // something is linked now: not first after the 15 s of an empty board
      }
      if (waits.length && v.net !== 'wait') { w = waits; waits = []; w.forEach(function (f) { if (v.net === 'ok' && v.at >= f.at) f.go(v); else if (v.net === 'ok' || v.pend) waits.push(f); else f.go(null); }); if (waits.length) hub.look(); }
      sync(v); draw();
    }
    function only() { S.no = true; close(true); host.textContent = ''; var p = h('p', { role: 'alert' }, 'This board is only for ' + ME + '.'); p.style.cssText = 'padding:16px;font-size:18px'; host.appendChild(p); if (opts.other) opts.other(); }
    /* the four slots follow the hub: what it links has a slot, what it let go of leaves it. What he only picked stays */
    function sync(v) {
      var was = S.drop; S.drop = S.me && v.net === 'ok' ? dropOf(v, events(), MEMO.lost, mark()) : S.drop;
      if (v.net !== 'ok') return;
      var up = upNow(v), dn = S.drop ? S.drop.nodes : [], old = was && was !== S.drop && seen(was, mark()) ? was.nodes : [];      // old: he has seen it on another board, so it leaves the slots here too. What he does with it here goes through see() and never gets this far
      S.slot = S.slot.map(function (n) { return n && !v.links[n] && !has(dn, n) && (has(S.up, n) || has(old, n) || n === PRA) ? 0 : n; }); S.up = up;
      v.list.concat(dn).forEach(function (n) { if (has(S.slot, n)) return; var i = S.slot.indexOf(0); if (i < 0 && v.links[n]) S.slot.forEach(function (x, k) { if (!v.links[x]) i = k; }); if (i >= 0) S.slot[i] = n; });
      if (near().concat(B.ev ? [].concat.apply([], B.ev.map(function (e) { return e.nodes; })) : []).some(function (n) { return !ROWS[n]; })) names();
    }
    function names() { if (!all && !S.names) { S.names = true; load().then(function () { if (on) draw(true); }, function () { /* numbers do */ }); } }

    /* ---- asl-board: read only. Every 2 s while something is linked, else every 15 s (under 16 KB each, from his own server), only while the board is on the screen ---- */
    function pace() { var v = view(); return B.miss ? [15e3, 6e4, 3e5][Math.min(B.miss, 3) - 1] : v.list.length || working(v) ? 2000 : 15000; }
    function newest(a) { return a.reduce(function (m, x) { return Math.max(m, x.id); }, 0); }
    function plan(ms) { clearTimeout(B.t); if (ms === undefined) ms = pace(); B.due = Date.now() + ms; if (on && !MEMO.off) B.t = setTimeout(ask, ms); }
    function ask() {
      if (!on || !S.me || MEMO.off || B.busy) return; clearTimeout(B.t); if (doc.hidden || root.navigator.onLine === false) return;      // visibilitychange asks again
      var c = B.ctl = root.AbortController ? new root.AbortController() : null, t = setTimeout(function () { if (c) c.abort(); done(null); }, 8000), over = false; B.busy = true;
      function get(again) {
        return Promise.resolve(GZ.page.token(again)).then(function (tok) {
          if (!tok || over) throw new Error('nothing sent');
          return root.fetch(say.api.replace(/aslhub$/, 'aslboard') + '/board', { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: c ? c.signal : undefined });
        });
      }
      function done(d) {
        if (over) return; over = true; clearTimeout(t); B.busy = false; if (!on) return;
        B.at = Date.now(); B.d = d; B.miss = d ? 0 : B.miss + 1; if (d) B.skew = Math.abs(d.now * 1000 - B.at - B.skew) > 1500 ? d.now * 1000 - B.at : B.skew;
        if (d) { var top = newest(d.events.list), news = B.top >= 0 && top !== B.top; B.top = top; B.ev = d.events.list; if (news) hub.look(); }      // something happened: ask the hub now, not in up to 20 s. After a miss B.ev stays: a drop is red until he has seen it
        sync(view()); draw(); plan();
      }
      get(false).then(function (r) { return r.status === 401 ? get(true) : r; }).then(function (r) { if (r.status === 403) MEMO.off = true; return r.ok ? r.json() : null; }).then(function (j) { done(clean(j)); }, function () { done(null); });
    }

    /* ---- what he can do. Everything that is sent goes through one of these, once for one tap ---- */
    function toast(t) { put(E.toast, t); clearTimeout(sayT); sayT = setTimeout(function () { put(E.toast, ''); }, 4500); }
    function sent(auto) { if (!auto) actAt = Date.now(); S.why = null; S.more = false; }      // auto = the board goes on by itself, no tap: a tap on Stop right after it counts
    function send(nodes, hours, force, auto) { sent(auto); nodes = nodes.filter(function (n) { return canPick(n, GZ.canLink); }); if (!nodes.length) { draw(); return; } MEMO.gone = null; see(nodes); if (!hub.link(order(nodes), hours, !!force, 'board')) S.why = say.NOTE.busy; draw(); }
    function see(nodes) { var d = S.drop; if (!d || (nodes && !nodes.some(function (n) { return has(d.nodes, n); }))) return; keep(SEEN, { id: newest(B.ev || []), at: Math.round(d.at / 1000) }); if (MEMO.lost && MEMO.lost.at <= d.at + 12e4) MEMO.lost = null; S.drop = null; }
    function link() { var v = view(), a = picked(v); if (a.length) start(a, S.m && S.m.m === 'drop' ? hoursBack(v, a) : hoursOf(v)); }
    function start(nodes, hours) { if (pairNew(nodes, view().list)) pairFirst(nodes, hours); else send(nodes, hours); }
    /* Grizzly with Corbett: the look at AllStar's own page that the card does before it offers Link (as the one-click button does, quicklink.js) */
    function fresh() { return new Promise(function (ok) { var f = { at: Date.now(), go: function (v) { clearTimeout(t); ok(v); } }, t = setTimeout(function () { waits = waits.filter(function (x) { return x !== f; }); ok(null); }, 25000); waits.push(f); hub.look(); }); }
    function pairFirst(nodes, hours) {
      var my = ++turn, was = view(); sent(); see(nodes); hub.forget(); S.check = nodes.slice(); draw();      // all of this try: none of them can be taken out meanwhile
      function mine() { return on && my === turn; }
      function end(t) { S.check = null; S.why = t; draw(); }
      function there(v) { return nodes.every(function (n) { return has(S.slot, n) && !v.links[n]; }); }
      function same(v) { return v.list.slice().sort().join() === was.list.slice().sort().join(); }
      fresh().then(function (v) {
        if (!mine()) return; if (!v) return end('Can’t reach your hub. Nothing was linked.'); if (v.busy || !same(v)) return end('Your hub’s links just changed. Nothing was linked.');
        return Promise.race([Promise.resolve().then(function () { return seat.check(mine); }).catch(function () { return { s: 'unknown', why: 'silent', g: [], c: [], at: Date.now() }; }), new Promise(function (r) { setTimeout(r, 40000, null); })]).then(function (r) {
          if (!mine()) return; if (!r) return end('AllStar is slow to answer. Nothing was linked.');
          return fresh().then(function (v) {
            if (!mine()) return; if (!v) return end('Can’t reach your hub. Nothing was linked.'); if (v.busy || !same(v)) return end('Your hub’s links just changed. Nothing was linked.');
            if (!there(v)) return end('The board changed meanwhile. Nothing was linked.');
            var o = GZ.top(r, v); if (o && o.btn === 'link') { S.check = null; send(nodes, hours, false, true); return; }
            end(!v.ready ? null : !o || r.s === 'free' || r.s === 'unknown' ? 'Can’t tell if they are linked already. Nothing was linked.' : r.s === 'hubs' ? 'Already linked through the hubs. Just talk.' : r.s === 'direct' ? 'Already linked to each other. Just talk.' : o.head + '. Nothing was linked.');
          });
        });
      }).catch(function () { if (mine()) end('That didn’t work. Nothing was linked.'); });
    }
    function unlink(nodes) { sent(); turn++; S.check = null; MEMO.un = nodes || true; MEMO.gone = null; hub.unlink(nodes || null, 'board'); }
    function stop() { var v = view(), x = v.busy && v.job ? v.job : v.pend; if (S.check) { turn++; S.check = null; sent(); draw(); toast('Stopped. Nothing was linked.'); return; } if (x) unlink(x.nodes); }
    function again() { var v = view(), a = canBack(v); if (a.length && a.length + v.list.length > 1) start(a, hoursBack(v, a)); else { see(); draw(); } }
    function leave() { var a = S.drop ? S.drop.nodes : [], v = view(); see(); S.slot = S.slot.map(function (n) { return has(a, n) && !v.links[n] ? 0 : n; }); draw(); }
    function settle() { var v = view(), j = v.job; S.why = null; S.hush = v.note; if (j && j.state === 'refused') hub.forget(); }
    function plug(n) {      // only fills a slot
      var v = view(); if (n === PRA) { toast('PRA: not from this node.'); return; } if (!canPick(n, GZ.canLink)) { toast('That number can’t be linked.'); return; }
      if (has(S.slot, n)) { toast(nm(n) + ' is on the board already.'); return; } if (working(v)) { toast('One moment, your hub is still working.'); return; }
      var i = S.target >= 0 && !S.slot[S.target] ? S.target : S.slot.indexOf(0); if (i < 0) { toast('The board holds four. Take one out first.'); return; }
      settle(); S.slot[i] = n; S.target = -1; var was = S.sheet; if (was) sheet(false); draw(); toast(nm(n) + ' is on the board. Not linked yet.');
      if (was) focus(E.slot[i].querySelector('button') || home());
    }
    function takeOut(n) { settle(); if (S.drop && has(S.drop.nodes, n)) { leave(); return; } S.slot = S.slot.map(function (x) { return x === n ? 0 : x; }); draw(); }
    function quick(a) { var v = view(); if (v.list.length || working(v)) return; settle(); S.slot = [a[0], a[1], 0, 0]; S.hours = null; draw(); }
    function behind(n) {
      var r = S.reach[n]; if (r && r.s === 'ok') { r.open = !r.open; draw(); return; }
      r = S.reach[n] = { s: 'wait' }; draw();
      A.reach(n, function () { return !on; }).then(function (x) { return x.ok ? { s: 'ok', open: true, partial: x.partial, l: x.links.map(function (l) { var f = freq({ desc: l.freq }); return [town(l.city), f || str(l.call, 12)].filter(Boolean).join(' ') || 'Node ' + l.node; }) } : { s: 'shy' }; }, function (e) { return { s: e && e.message === 'budget' ? 'many' : 'err' }; }).then(function (x) { if (on) { S.reach[n] = x; draw(); } });
    }
    function find(i) { S.target = i; if (box.dataset.w === 'l') focus(E.q); else sheet(true); }
    function sheet(x) { S.sheet = x; E.sheet.hidden = !x; E.main.inert = x; size(); if (x) { E.sheet.scrollTop = 0; shelf(); focus(E.sheet.querySelector('h2')); } else { S.target = -1; if (box.contains(doc.activeElement) || doc.activeElement === doc.body) focus(home()); } }
    function home() { return S.sheet ? E.sheet.querySelector('h2') : E.hub.querySelector('h2') || box; }

    /* ---- drawing. Each part only when it differs ---- */
    var acts = { link: link, stop: stop, all: function () { unlink(); }, again: again, leave: leave, got: leave, force: function () { var j = view().job; if (j) send(j.nodes, j.hours, true); }, no: function () { settle(); draw(); }, try: function () { sent(); hub.look(); draw(); }, more: function () { S.more = !S.more; draw(); } };
    function act(k, text, cls, off) { return h('button.k' + (cls || ''), { k: k, 'data-act': k, disabled: off, on: acts[k] }, text); }
    function draw(force) {
      if (!on) return;
      if (!S.me) { if (E.wait) put(E.wait, middle({ v: view(), say: say, list: list }).head); return; }          // a page of its own: nothing until the hub says who is signed in
      if (E.wait) { E.wait.remove(); E.wait = null; E.cols.hidden = E.bar.hidden = false; size(); }
      var v = view(), m = S.m = middle({ v: v, say: say, list: list, drop: S.drop, gone: goneWords(MEMO.gone, events(), v, say, list), had: MEMO.had, picked: picked(v), check: S.check && [GRIZ, CORB], why: S.why, hush: S.hush }), t = Date.now(), srv = (t + B.skew) / 1000;
      var up = upNow(v), k = B.d && t - B.at < 7000 ? talk(B.d, up, nm, srv, clockS) : null;
      if (force) [E.hub, E.bar, E.hist, E.nodes, E.quick].concat(E.slot).forEach(function (e) { e.key = null; });
      drawHub(v, m, k); E.slot.forEach(function (e, i) { drawSlot(e, i, v, k); }); drawBar(v, m); drawQuick(v); drawSide(srv); shelf(); air(k); cord(v, k);
      put(E.live, m.tone === 'bad' ? '' : m.head + (m.sub ? ' ' + m.sub : '')); put(E.loud, m.tone === 'bad' ? m.head + ' ' + m.sub : '');
    }
    function drawHub(v, m, k) {
      var p = picked(v), on2 = v.list.concat(p), hi = m.tone === 'bad' || m.m === 'refused' || !on2.length || (v.net !== 'ok') ? '' : hello(order(on2), row), hrs = say.choices(v), cur = hoursOf(v), canEnd = v.net === 'ok' && !!(v.ends || v.open) && !p.length && !working(v) && m.m !== 'drop' && m.m !== 'refused';
      var ask2 = v.net === 'ok' && v.ready && p.length && p.length + v.list.length > 1 && !working(v) && m.m !== 'drop' && m.m !== 'refused', first = ask2 && has(p, GRIZ) && !!v.links[CORB], longer = ask2 && v.list.length && cur && (v.open ? 'you unlink' : v.ends > v.now + cur * 36e5 ? say.clock(v.ends) : ''), j = v.job, drop = m.m === 'drop', gone = drop ? dropped(v) : [], can = drop && v.ready ? canBack(v) : [], how = can.length && can.length + v.list.length > 1 ? ' ' + term(v, say, hoursBack(v, can)) : '';
      E.hub.dataset.tone = m.tone; E.hub.dataset.m = m.m;
      if (fill(E.hub, JSON.stringify([m, !!k, hi, ask2 && hrs, first, longer, canEnd, S.more, gone, can, how, v.ready, j && j.state === 'refused' && [j.code, j.mine]]), function () {
        return [h('h2', { tabindex: '-1' }, m.head), m.sub && h('p', null, m.sub), k && (E.air = h('div.air', null, h('b'), h('span'))),
          drop && h('div.two', null, can.length && act('again', 'Plug ' + (can.length < gone.length ? list(can) : can.length > 1 ? 'them' : 'it') + ' back in' + how), can.length && v.list.length ? act('leave', gone.length > 1 ? 'Leave them out' : 'Leave it out') : act('got', 'Got it')),
          m.m === 'refused' && h('div.two', null, j && j.state === 'refused' && has(['unknown', 'net'], j.code) && j.mine && !S.why && act('force', 'Link anyway', '.un'), act('no', j && j.state === 'refused' && has(['unknown', 'net'], j.code) && j.mine && !S.why ? 'Don’t link' : 'OK')),
          ask2 && h('fieldset', null, h('legend', null, 'Keep ' + (v.list.length ? 'all of them' : 'them') + ' linked:'), h('div.hrs' + (hrs.length < 4 ? '.three' : ''), null, hrs.map(function (x) {
            var r = h('input', { type: 'radio', name: 'pbhrs', k: 'h' + x }), l = h('label' + (x === cur ? '.on' : ''), { 'data-u': x ? null : '1' }, r, say.hrs(x)); r.checked = x === cur;
            r.onchange = function () { S.hours = x; [].forEach.call(l.parentNode.children, function (c) { c.className = c === l ? 'on' : ''; }); draw(); }; return l; }))),
          first ? h('p.hi', null, 'Unlink Corbett first, then link both. Your hub may drop Grizzly otherwise.') : longer && h('p.hi', null, 'It already runs until ' + longer + '. Linking doesn’t shorten that.'),
          canEnd && (S.more ? h('fieldset', null, h('legend', null, 'From now, keep it linked:'), h('div.hrs' + (hrs.length < 4 ? '.three' : ''), null, hrs.map(function (x) { return h('button', { k: 'x' + x, 'data-act': 'x', 'data-u': x ? null : '1', on: function () { sent(); hub.extend(x); draw(); } }, say.hrs(x)); }))) : h('div.two', null, act('more', 'Change the time'))),
          hi && h('p.hi', null, hi)];
      })) E.hub.turned = Date.now();
      if (!k) E.air = null;
    }
    function drawSlot(e, i, v, k) {
      var n = S.slot[i], l = n && v.links[n], r = n && row(n), w = n && S.reach[n], busy = working(v), empty = S.slot.indexOf(0) === i, st = !n ? '' : S.drop && has(S.drop.nodes, n) && !l ? 'drop' : l ? v.net !== 'ok' ? 'was' : l.going ? 'work' : l.up ? 'up' : l.back ? 'back' : 'work' : (v.busy && v.job && has(v.job.nodes, n)) || (S.check && has(S.check, n)) || (v.pend && v.pend.kind === 'link' && has(v.pend.nodes, n)) ? 'work' : 'in';
      var tag = { drop: S.drop && 'Dropped ' + say.clock(S.drop.at), up: 'Linked', was: l && (l.up ? 'Linked at ' : 'Last seen at ') + say.clock(v.at), back: 'Coming back', work: l && l.going ? 'Unlinking…' : l ? 'Linking…' : 'Checking…', in: 'Not linked yet' }[st] || '', by = st === 'up' ? (l.by ? 'By ' + l.by + ', since ' : 'Since ') + say.clock(l.since) : '', tuned = GZ.page.tuned && GZ.page.tuned() === n, off = v.net === 'wait' || v.net === 'denied';
      e.dataset.st = st; e.dataset.t = !k || st !== 'up' ? '' : has(k.who, n) ? 'from' : k.who.length ? 'to' : ''; if (e.dataset.t) tag = e.dataset.t === 'from' ? 'Talking' : 'Hearing it';
      e.classList.toggle('none', !n); e.hidden = phone && !n && !empty;
      fill(e, JSON.stringify([n, n && nm(n), r && 1, st, by, w, busy, tuned, off, !n && board().length < 2]), function () {
        if (!n) return [h('button', { k: 'add', disabled: busy || off, on: function () { find(i); }, 'aria-label': 'Slot ' + (i + 1) + ', empty. Plug in a repeater' }, board().length < 2 ? 'Plug in a repeater' : 'Add another')];
        var x = w && w.s === 'ok' && w.l.length;
        return [h('div.nm', null, h('b', null, nm(n)), h('span', null, [r && freq(r), r && str(r.call, 12)].filter(Boolean).join(' ') || 'Node ' + n)), e.tag = h('span.tag'), by && h('p.by', null, by),
          !w ? h('button.lk', { k: 'far', on: function () { behind(n); } }, 'What is behind it?') : w.s === 'wait' ? h('p.lk', null, 'Looking behind it…') : w.s === 'shy' ? h('p.lk', null, 'It doesn’t say what is behind it') : w.s === 'many' ? h('button.lk', { k: 'far', on: function () { behind(n); } }, 'Try again in a minute') : w.s === 'err' ? h('button.lk', { k: 'far', on: function () { behind(n); } }, 'AllStar’s page didn’t answer. Try again') : !w.l.length ? h('p.lk', null, w.partial ? 'Nothing seen behind it, but not everything answered' : 'Nothing else behind it')
            : h('button.lk', { k: 'far', 'aria-expanded': String(!!w.open), on: function () { behind(n); } }, 'Also reaches ' + (w.partial ? 'at least ' : '') + w.l.length + ' more'),
          x && w.open && h('ul.far', null, w.l.slice(0, 30).map(function (t) { return h('li', null, t); })),
          opts.listen && (tuned ? h('p.lk', null, 'The app is on this one') : h('button.lk', { k: 'ear', on: function () { opts.listen(n); }, 'aria-label': 'Listen to ' + nm(n) + ' in the app. Changes its channel' }, 'Listen in the app (changes its channel)')),
          st !== 'work' && h('div.acts', null, l ? h('button.k', { k: 'out', 'data-act': 'out', disabled: !!v.pend, on: function () { unlink([n]); }, 'aria-label': 'Unlink ' + nm(n) }, 'Unlink') : h('button.k', { k: 'out', on: function () { takeOut(n); }, 'aria-label': 'Take ' + nm(n) + ' out' }, 'Take out'))];
      });
      if (n) put(e.tag, tag);
    }
    function drawBar(v, m) {
      var p = picked(v), n = v.list.length, busy = working(v), up = upNow(v).length, room = p.length + n <= MOST, can = v.net === 'ok' && v.ready && p.length && p.length + n > 1 && room && !busy, U = n && v.net !== 'denied' && !(v.pend && v.pend.kind === 'unlink' && !v.pend.lost), away = m.m === 'away' || m.m === 'doubt';
      var kind = S.check || (v.busy && !(v.pend && v.pend.kind === 'unlink')) || (v.pend && v.pend.kind === 'link') ? 'stop' : away ? 'away' : can ? 'link' : n ? 'on' : 'none', how = m.m === 'drop' || m.m === 'refused' ? ' ' + term(v, say, m.m === 'drop' ? hoursBack(v, p) : hoursOf(v)) : ''; E.bar.dataset.kind = kind;      // how: there the middle shows no hours to choose
      E.bar.className = 'pb-bar' + (m.m === 'drop' ? ' bad' : '');
      fill(E.bar, JSON.stringify([kind, m.m, m.tone, p, n, up, U, m.m === 'drop' && m.head, S.drop && S.drop.nodes, p.map(nm), how]), function () {
        var un = U && act('all', n > 1 ? 'Unlink all' : 'Unlink', '.un'); E.left = null;
        if (kind === 'stop') return [h('div.w', null, m.m === 'link' ? 'Linking…' : m.m === 'doubt' ? 'Not sure it linked' : 'Checking for a loop…'), act('stop', 'Stop', '.un')];
        if (kind === 'away') return [act('try', 'Try again', '.full'), un];
        if (kind === 'link') return [act('link', 'Link ' + (n ? list(p) + ' too' : p.length > 2 ? 'all ' + (p.length === 3 ? 'three' : 'four') : list(p)) + how, '.go.full'), un];
        if (kind === 'on') return [h('div.w', null, m.m === 'drop' ? list(S.drop.nodes) + ' dropped' : m.m === 'unlink' ? 'Unlinking…' : up > 1 ? 'Linked' : m.m === 'down' ? 'Can’t link right now' : list(v.list), E.left = h('small')), un];
        return [m.m === 'wait' || m.m === 'ask' || m.m === 'unlink' ? h('div.w', null, m.head) : m.m === 'down' || m.m === 'denied' ? h('div.w', null, 'Can’t link right now') : h('button.k.full', { k: 'plug', on: function () { find(-1); } }, p.length ? 'Plug in another' : 'Plug in a repeater')];
      });
      if (E.left) put(E.left, v.net === 'ok' && !(v.pend && v.pend.kind === 'unlink') ? v.open ? 'Until you unlink' : v.ends ? left(v.ends - v.now) : '' : '');
    }
    function drawQuick(v) {
      var show = v.net === 'ok' && v.ready && !v.list.length && !working(v) && !S.drop; E.quick.hidden = !show; if (!show) return;
      fill(E.quick, 'q' + !!all, function () { return [h('p', null, 'Quick patches'), h('div.chips', null, [[GRIZ, CORB], [GRIZ, 559390], [CORB, 27953]].map(function (a, i) { return h('button.k', { k: 'q' + i, on: function () { quick(a); } }, name(a[0]) + ' + ' + name(a[1])); }))]; });
    }
    function drawSide() {
      var d = B.d; E.side.hidden = !d; box.dataset.side = d ? 'yes' : 'no'; if (!d) return; var ev = events(), now = Date.now(), today = new Date(now).toDateString(), rows = ev.map(function (e) { return { t: eventWords(e, say, function (a) { return join(order(a).map(function (n) { return name(n, a); })); }), at: (new Date(e.t).toDateString() === today ? '' : new Date(e.t).toLocaleDateString('en-US', { weekday: 'short' }) + ' ') + say.clock(e.t), bad: e.kind === 'dropped' && has(RED, e.why) }; }).filter(function (x) { return x.t; }), cut = S.all ? 40 : 6;
      fill(E.hist, JSON.stringify([rows, d.events.ok, cut]), function () { return [!d.events.ok && rows.length && h('p.hint', null, 'May be old.'), !rows.length && h('p.hint', null, 'Nothing yet.'), h('ul.ls', null, rows.slice(0, cut).map(function (x) { return h('li' + (x.bad ? '.bad' : ''), null, h('time', null, x.at), h('span', null, x.t)); })), rows.length > 6 && h('button.lk', { k: 'all', on: function () { S.all = !S.all; draw(); } }, S.all ? 'Show less' : 'Show more')]; });
      fill(E.nodes, JSON.stringify(d.nodes), function () { return [h('ul.ls', null, d.nodes.list.map(function (x) { return h('li', null, h('span', null, x.name), h('span.st' + (d.nodes.ok && x.up === true ? '.y' : d.nodes.ok && x.up === false ? '.n' : ''), null, nodeWords(x, d.nodes.ok, clockS))); }))]; });
    }
    function air(k) { if (!E.air || !k) return; E.air.className = 'air' + (k.who.length ? ' live' : ''); put(E.air.firstChild, k.line); put(E.air.lastChild, k.sub); }

    /* ---- the shelf: a column on a wide window, else a sheet over the board ---- */
    function load() { return A.load(LIST).then(function (a) { if (!all) { all = a; a.forEach(function (r) { ROWS[r.node] = r; }); } return a; }); }
    function shelfRow(n, w) {
      var r = row(n), no = n === PRA, here = has(S.slot, n), f = r && freq(r), s = has(stars(), n), t = name(n);
      return h('li.rw', null, h('button.pl', { k: w + n, 'aria-disabled': no || here ? 'true' : null, on: function () { plug(n); } }, h('b', null, t + (f && t.indexOf(f) < 0 ? ' ' + f : '')), h('span', null, no ? 'Not from this node · ' + n : (here ? 'On the board · ' : '') + [r && str(r.city, 40), r && str(r.call, 12), n].filter(Boolean).join(' · ') + (r || !all ? '' : ' · not in the list'))),
        !no && h('button.s', { k: w + 's' + n, 'aria-pressed': String(s), 'aria-label': t + ', favorite', on: function () { keep(STARS, s ? stars().filter(function (x) { return x !== n; }) : [n].concat(stars())); shelf(); } }, s ? '★' : '☆'));
    }
    function surprise() { load().then(function (a) { var l = a.filter(function (r) { return freq(r) && town(r.city) && canPick(r.node, GZ.canLink) && !A.mine[r.node] && !has(S.slot, r.node); }); if (on && l.length) plug(l[Math.floor(Math.random() * l.length)].node); }, function () { toast('The node list would not load.'); }); }
    function shelf() {
      if (!E.find.isConnected || (E.sheet.hidden && box.dataset.w !== 'l')) return; if (!all) names();
      var q = S.q.trim(); fill(E.res, JSON.stringify([q, !!all, S.slot, S.lim, stars()]), function () {
        if (!q) return [h('div.chips', null, ['North Carolina', 'Hawaii', 'Alaska', 'New Zealand'].map(function (t, i) { return h('button.k', { k: 'go' + i, on: function () { E.q.value = S.q = t; S.lim = 40; shelf(); } }, t); }), h('button.k', { k: 'sup', on: surprise }, 'Surprise me')),
          h('h3', null, 'Favorites'), h('ul', null, stars().concat(PRA).map(function (n) { return shelfRow(n, 'f'); }))];
        if (/^\d+$/.test(q)) return [q.length < 4 ? h('p.hint', null, 'A node number has at least 4 digits.') : +q === PRA || canPick(+q, GZ.canLink) ? h('ul', null, shelfRow(+q, 'r')) : h('p.hint', null, /^6978/.test(q) ? 'Your own nodes can’t be plugged in.' : 'That number can’t be linked.')];
        if (!state(q) && !A.wants(q)) return [h('p.hint', null, 'Type a little more.')]; if (!all) return [h('p.hint', null, 'Getting the node list…')];
        var f = search(all, q, A.find), l = f.rows.filter(function (r) { return !A.mine[r.node] && GZ.canLink(r.node); }), cut = l.slice(0, S.lim);
        return [l.length ? h('ul', null, cut.map(function (r) { return shelfRow(r.node, 'r'); })) : h('p.hint', null, 'Nothing found. Try a city, a state or a call sign.'), l.length > cut.length ? h('button.k', { k: 'more', on: function () { S.lim += 40; shelf(); } }, 'Show more (' + (l.length - cut.length) + ')') : f.total > f.rows.length && h('p.hint', null, 'First ' + f.rows.length + ' of ' + f.total + '. Add a word to narrow it.')];
      });
    }

    /* ---- the cords ---- */
    var NS = 'http://www.w3.org/2000/svg';
    function sv(t, a, to) { var e = doc.createElementNS(NS, t), k; for (k in a) e.setAttribute(k, a[k]); to.appendChild(e); return e; }
    function makeCords() {
      [0, 1, 2, 3].forEach(function (i) { var c = cords[i] = { a: sv('circle', { r: 8 }, E.art), b: sv('circle', { r: 8 }, E.art), n: 0, off: 0 }; c.g = sv('g', { 'class': 'c' + i }, E.art); c.sh = sv('path', { 'class': 'sh' }, c.g); c.jk = sv('path', { 'class': 'jk' }, c.g); c.fl = sv('path', { 'class': 'fl' }, c.g); c.p = sv('g', {}, c.g); sv('rect', { x: -2.5, y: -7, width: 5, height: 9, rx: 1 }, c.p); sv('rect', { x: -6, y: -22, width: 12, height: 16, rx: 3 }, c.p); });
    }
    function cord(v, k) {
      var s = E.stage.getBoundingClientRect(), z = s.width / E.stage.offsetWidth || 1, hb = E.hub.getBoundingClientRect(), shown = E.slot.filter(function (e) { return !e.hidden; }).length, more = false; if (!s.width) return;
      E.slot.forEach(function (e, i) {
        var c = cords[i], n = S.slot[i], st = e.dataset.st, r = e.getBoundingClientRect(), up = i < 2, len, to, x, y, hx, hy, d = phone ? -1 : up ? 1 : -1, bx = s.left + 2 * z, by = s.top + 2 * z; c.a.style.display = c.b.style.display = e.hidden || (phone && !n) ? 'none' : ''; if (e.hidden) { c.g.style.display = 'none'; c.n = 0; return; }
        if (phone) { x = (r.left - bx) / z; y = (r.top - by) / z + Math.min(30, r.height / z / 2); hx = 12 + 11 * (shown - 1 - i); hy = (hb.bottom - by) / z; }
        else { x = (r.left + r.width / 2 - bx) / z; y = ((up ? r.bottom : r.top) - by) / z - d * 13; hx = (hb.left - bx + hb.width * (i % 2 ? .66 : .34)) / z; hy = ((up ? hb.top : hb.bottom) - by) / z; }
        c.a.setAttribute('cx', x); c.a.setAttribute('cy', y); c.b.setAttribute('cx', hx); c.b.setAttribute('cy', hy); c.b.setAttribute('class', st === 'up' ? 'up' : ''); c.a.setAttribute('class', st === 'up' ? 'up' : ''); c.g.style.display = n ? '' : 'none'; if (!n) { c.n = 0; return; }
        len = Math.abs(hy - y); to = st === 'up' ? 0 : st === 'drop' ? Math.min(len * .45, 60) : 12; if (c.n !== n) { c.n = n; c.off = still.matches ? to : len * .6; }      // a new cord comes out of its own jack
        c.off = still.matches || Math.abs(to - c.off) < .6 ? to : c.off + (to - c.off) * .22; if (c.off !== to) more = true;
        var tx = hx, ty = hy - d * c.off, ey = ty - d * 20, p = phone ? 'M' + x + ' ' + y + 'C' + tx + ' ' + y + ' ' + tx + ' ' + y + ' ' + tx + ' ' + Math.min(y, ey + 8) + 'L' + tx + ' ' + ey : 'M' + x + ' ' + y + 'C' + x + ' ' + (y + d * len * .6) + ' ' + tx + ' ' + (ey - d * len * .5) + ' ' + tx + ' ' + ey;
        c.sh.setAttribute('d', p); c.jk.setAttribute('d', p); c.fl.setAttribute('d', p); c.p.setAttribute('transform', 'translate(' + tx + ' ' + ty + ') rotate(' + (d > 0 ? 0 : 180) + ')'); c.g.setAttribute('class', 'c' + i + (st === 'drop' ? ' drop' : '') + (e.dataset.t ? ' ' + e.dataset.t : ''));
      });
      cancelAnimationFrame(raf); if (more) raf = requestAnimationFrame(function () { if (on) cord(v, k); });
    }

    function size() {
      if (!on) return; var w = box.clientWidth, was = box.dataset.w, now = phone ? 's' : w >= 980 ? 'l' : w >= 600 ? 'm' : 's'; box.dataset.w = now;
      if (was !== now) { (now === 'l' ? E.shelf.lastChild : E.sheet).appendChild(E.find); E.shelf.hidden = now !== 'l'; if (now === 'l') { E.cols.insertBefore(E.shelf, E.cols.firstChild); if (S.sheet) sheet(false); } if (S.me) draw(); }
      E.main.style.setProperty('--mh', Math.max(200, E.main.clientHeight - 16) + 'px'); E.sheet.style.height = E.main.offsetHeight + 'px';
    }
    function build() {
      box = h('div.pb', { 'data-look': opts.look });
      E.slot = [0, 1, 2, 3].map(function (i) { return h('div.slot' + (i > 1 ? '.low' : '') + '.none'); }); E.hub = h('div.pb-hub'); E.art = doc.createElementNS(NS, 'svg'); E.art.setAttribute('class', 'pb-art'); E.art.setAttribute('aria-hidden', 'true');
      E.stage = h('div.pb-stage', null, E.slot[0], E.slot[1], E.hub, E.slot[2], E.slot[3], E.art); E.quick = h('div.pb-quick'); E.hist = h('div.in'); E.nodes = h('div.in');
      E.side = h('div.pb-side', null, h('section.card', null, h('h2', null, 'What happened lately'), E.hist), h('section.card', null, h('h2', null, 'Your nodes'), E.nodes)); E.side.hidden = true; box.dataset.side = 'no';
      E.q = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: 40, id: 'pbq' }); E.q.oninput = function () { S.q = E.q.value; clearTimeout(typeT); S.lim = 40; typeT = setTimeout(shelf, 200); }; E.res = h('div');
      E.find = h('div.pb-find', null, h('label', { 'for': 'pbq' }, 'City, state, call sign, frequency or node number'), E.q, E.res); E.shelf = h('section.card.pb-shelf', null, h('h2', null, 'Find a repeater'), h('div.in')); E.shelf.hidden = true;
      E.sheet = h('div.pb-sheet', { role: 'region', 'aria-label': 'Find a repeater' }, h('div.hd', null, h('h2', { tabindex: '-1' }, 'Find a repeater'), h('button.k', { on: function () { sheet(false); } }, 'Back to the board'))); E.sheet.hidden = true;
      E.cols = h('div.pb-cols', null, E.shelf, h('div', { style: 'min-width:0' }, E.stage, E.quick), E.side); E.main = h('div.pb-main', null, E.cols); E.bar = h('div.pb-bar', { role: 'group', 'aria-label': 'Link and unlink' });
      E.toast = h('div.pb-toast', { role: 'status' }); E.live = h('div.sr', { role: 'status' }); E.loud = h('div.sr', { role: 'alert' });
      [E.main, E.sheet, E.bar, E.toast, E.live, E.loud].forEach(function (e) { box.appendChild(e); }); host.textContent = ''; host.appendChild(box); makeCords();
      if (!S.me) { E.cols.hidden = E.bar.hidden = true; E.main.insertBefore(E.wait = h('p.hint', { role: 'status' }, say.AWAY.wait[0]), E.cols); }
      box.addEventListener('click', function (e) {      // one tap, one request: not the second half of a double tap, and not on words that changed under the finger
        var b = e.target.closest && e.target.closest('[data-act]'), t = Date.now(), p = b && b.closest('.pb-hub,.slot,.pb-bar'); if (!b) return; if (e.detail > 1 || t - actAt < 700 || (p && t - p.turned < (p === E.hub ? 500 : 350))) { e.preventDefault(); e.stopImmediatePropagation(); }
      }, true);
      box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.repeat && e.target.tagName === 'BUTTON') e.preventDefault(); if (e.key === 'Enter' && e.target === E.q) { clearTimeout(typeT); S.q = E.q.value; shelf(); } });
    }
    function tick() { if (!on) return; if (!opts.alone && GZ.page.call() !== ME) { close(); if (opts.leave) opts.leave(); return; } if (!doc.hidden) draw(); }
    function shown() { if (!on || doc.hidden) return; hub.wake(); if (!B.busy) plan(0); draw(); }
    function heard(e) { if (!on) return; if (e.key === SEEN) { sync(view()); draw(); } else if (e.key === PING) hub.look(); else if (e.key === STARS) shelf(); }
    function close(quiet) {      // sends nothing, to nobody
      if (!on) return; on = false; turn++; hub.close(); clearInterval(tickT); [B.t, typeT, sayT].forEach(clearTimeout); cancelAnimationFrame(raf); if (B.ctl) B.ctl.abort(); if (ro) ro.disconnect(); waits.forEach(function (f) { f.go(null); }); waits = [];
      doc.removeEventListener('visibilitychange', shown); root.removeEventListener('online', shown); root.removeEventListener('storage', heard); if (live === me) live = null; if (!quiet) host.textContent = '';
    }
    var me = { close: function () { close(); }, home: home, focus: function () { focus(home()); },
      /* the keys that must not talk while the board is there: all but the pedal's (F24, any F key, Ctrl), and Ctrl too while words in here are marked */
      keys: function (code) { if (/^F\d+$/.test(code)) return false; if (!/^Control/.test(code)) return true; var s = root.getSelection(); return !!String(s).trim() && box.contains(s.anchorNode); }, look: function () { if (on) hub.look(); },
      escape: function () { if (!S.sheet) return false; sheet(false); return true; } };          // true = Escape closed the sheet, not the board
    live = me; lend(); build(); size(); if (root.ResizeObserver) { ro = new root.ResizeObserver(function () { if (!on) return; size(); if (S.me) cord(view(), null); }); [box, E.stage, E.hub, E.bar].concat(E.slot).forEach(function (e) { ro.observe(e); }); }
    doc.addEventListener('visibilitychange', shown); root.addEventListener('online', shown); root.addEventListener('storage', heard); tickT = setInterval(tick, 1000); hub.open(); draw(); load().then(function () { if (on) draw(true); }, function () { /* numbers do */ });
    return me;
  }
  /* the card or the one-click button on the same page linked something: look at once */
  var feeding = false, lent = false;
  function lend() { if (lent || !GZ.page) return; lent = true; var was = GZ.page.held; GZ.page.held = function () { if (was) was.apply(this, arguments); if (live && !feeding) live.look(); }; }

  /* ==== the phone app: a button in Find, under Link repeaters, and a page over the screen ==== */
  var page = null, inst = null;
  function shut(quiet) { if (!page) return; GZ.page.shield(); if (inst) inst.close(); inst = null; page.remove(); page = null; if (!quiet) focus(doc.querySelector('[data-fk="patch"]')); }
  function open() {
    if (page || !able() || GZ.page.call() !== ME) return; style(); var b = h('button.gzback', { 'aria-label': 'Back', on: function () { shut(); } }, '‹'), body = h('div'); body.style.cssText = 'flex:1 1 auto;min-height:0;display:flex;flex-direction:column';
    page = h('div', { id: 'patch', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pbh' }, h('div.fdtop', null, h('div.fdhd', null, b, h('h2', { id: 'pbh', tabindex: '-1' }, 'Patch board'))), body); doc.body.appendChild(page);
    inst = mount(body, { look: 'phone', leave: function () { shut(true); }, listen: GZ.page.asl() ? function (n) { shut(true); GZ.page.listen(n); } : null }); focus(page.querySelector('#pbh'));
  }
  doc.addEventListener('keydown', function (e) {      // Find is still open underneath
    if (!page || (e.key !== 'Escape' && e.key !== 'Tab')) return; e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (!(inst && inst.escape())) shut(); return; }
    var f = [].filter.call(page.querySelectorAll('button,input'), function (x) { return x.offsetParent !== null && !x.disabled && !x.closest('[inert]'); }), a = f[0], z = f[f.length - 1], c = doc.activeElement; if (!a) return;
    if (!page.contains(c)) { e.preventDefault(); a.focus(); } else if (e.shiftKey ? c === a : c === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  }, true);
  function button(host, call) { if (call !== ME || !able()) return; var b = h('button.gzgo', { on: open }, h('b', null, 'Patch board'), h('span', null, 'Link up to four repeaters')); b.dataset.fk = 'patch'; host.appendChild(b); }

  root.HoldenPatch = { mount: mount, able: able, pure: pure, button: button, close: function () { shut(true); } };
})(typeof window !== 'undefined' ? window : globalThis);
