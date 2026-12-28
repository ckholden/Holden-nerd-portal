/* grizlink.js (12-25, offline build, NOT live): "Link repeaters" inside Find, KJ7DTS and KK7ION only.
   Top:    are Grizzly and Corbett linked right now, directly, through the hubs or by the link node, and one tap to link them.
   Below:  the link hub, through asl-hub on his server: what is on it, add, remove, time left.
   Whose:  /status says which node the hub is (`node`). 697846 = a node of its own: the app's AllStar is free, nothing here asks or says
           anything when he tunes. 697840 or missing = the older hub, on the app's own node: only then Asking and Saying below hold, and
           only KJ7DTS gets in. The page remembers the last answer, so the hub is not asked for it at a tune.
   Asking: while his node links others, tuning AllStar to some other node would undo that. Gate (below) asks him first. index.html calls it
           at every tune of AllStar. No answer from the hub in 3 s, or no hub at all: the tune goes ahead as if this file were not here.
           An answer that comes later still counts: if the relay had to refuse that tune, he is asked then. No talking while a tune waits.
   Saying: the line over the talk button names what his node links to the one the app is on (Held). For that the hub is asked at most once
           a minute, only on an AllStar node with the app on the screen, and every 10 minutes when it doesn't answer.
   First:  KK7ION's button waits for the first answer that names a node of its own. That look has its full time, and while Find is open and
           no answer came it is made again each minute; after a "not for you" (403) every 10 minutes.
   By phone: the codes for AllStar's phone line, folded away. "Call" is a plain phone link that he taps; it holds the public
           number only (an iPhone refuses * and # in a phone link). It never asks for, keeps or sends the AllStar PIN.
   Opening the screen links nothing. A tap sends one request, never repeated by itself; after a lost answer it asks /status again.
   Asked:  AllStarLink's public stats API, node numbers only, through asldir.js and its shared 12-a-minute counter; and asl-hub, only
           while this screen is open, AllStar is being tuned or is on the Talk screen, with the sign-in token in the Authorization header.
   Rule:   a link button or link code shows only on PROOF that they are not joined: one side's whole network was read, every node
           in it reported, and the other repeater is not in it. Anything less is "can't tell", because a second path between them
           is an audio loop. The hub checks again itself before it links.
   Long links (12-26): a hub whose /status has 0 in `hours` can keep a link until somebody unlinks, and links it again by itself when the far side
           dropped it (`back` on that link). Then "Until I unlink" is one of the choices and the one that is on. An older hub: 4 hours, as before.
   Text goes in with textContent only. */
(function (root) {
  'use strict';
  var GRIZ = 551583, CORB = 27584, KHUB = 551584, JHUB = 2554;
  var MAX_LOOKS = 10, HOLD = 150000, AGAIN = 62000, EVERY = 120000;   // looks per check, stop trusting after, soonest re-check (asldir.js allows 12 looks a minute), automatic re-check
  var LINE = '+17632300000', LINE_TEXT = '(763) 230-0000', WHO = ['KJ7DTS', 'KK7ION'], APP = 697840;      // APP = the app's own node, and tonight's hub
  /* Holden Phone's own Link / Unlink buttons (VOIP's half). '' until VOIP has built them: the card then only shows the call by hand. */
  var PHONE = '';

  function priv(n) { return n < 2000; }       // private numbers are used again on many systems: the same one on two sides proves nothing
  function has(list, n) { return list.indexOf(n) >= 0; }
  function ourNode(n) { return n >= 697840 && n <= 697849; }

  /* ---- one node: {ok, two:[nodes], ears:[one-way or still connecting], mine, name:{node: words}} or null = no answer ---- */
  function look(A, n, hub) {      // hub = the node the hub is on. On a node of its own, every other node of ours is a dead end: it has one link, and nothing passes through it
    var free = !!hub && hub !== APP; function leaf(l) { return free && ourNode(l.node) && l.node !== hub; }
    return A.reach(n, function () { return true; }).then(function (r) {      // "true" = this node only, one request
      var own = r.own || {}, ears = (r.ears || []).filter(function (l) { return !leaf(l); }), o = { ok: !!r.ok, two: [], ears: [], mine: free ? hub in own : !!r.mine, hub: !!own[hub || APP], name: {}, sink: false };
      (r.links || []).forEach(function (l) { if (leaf(l)) return; o.two.push(l.node); o.name[l.node] = say(l); });
      ears.forEach(function (l) { o.ears.push(l.node); });
      o.sink = o.ok && !o.mine && !o.two.length && o.ears.length > 0 && ears.every(function (l) { return l.rx; });      // it only listens, on every link: nothing can pass through it
      return o;
    }, function (e) { return e && e.message === 'budget' ? { ok: false, busy: true, two: [], ears: [], name: {} } : null; });
  }
  /* a look that asks a silent node once more, two of them per check (12-26: one lost answer said "can't tell" for a minute). The second answer counts like a first one, never less proof */
  function patient(A, hub, on, wait) {
    var left = 2;
    return function (n) {
      return look(A, n, hub).then(function (o) {
        if (!left || !on() || (o && (o.ok || o.busy))) return o;
        left--;
        return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
          if (!on()) return o;
          if (A.forget) A.forget(n);
          return look(A, n, hub).then(function (p) { return p && !p.busy ? p : o; });
        });
      });
    };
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
      var g = r[0], c = r[1], G = g && g.ok, C = c && c.ok, out = { s: 'unknown', why: '', ours: !!(C && c.mine), hub: !!(G && g.hub && C && c.hub), g: [], c: [], more: false };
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
    silent: 'One of the nodes didn\u2019t answer. It will check again by itself.',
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
      o.say.push('This can\u2019t tell if a net is on. Listen first.');
      o.label = 'Link'; o.code = '*3' + CORB; o.act = 'link';
    } else {
      o.cls = 'warn'; o.head = 'Can\u2019t tell if they are linked';
      o.say.push(WHY[v.why] || WHY.big);
      o.say.push('So there is no link code here. Listen on both, or ask on the air.');
      o.label = 'Unlink, only if you made a link'; o.code = '*1' + CORB; o.act = 'unlink';
    }
    if (v.hub) o.say.push('AllStar shows your own node on both of them too.'); else if (v.ours) o.say.push('One of our own AllStar nodes is on Corbett now too.');
    return o;
  }
  /* ==== the link hub, through asl-hub on his server. Sends only while the screen is open, one request for one tap.
     After a lost answer it asks /status again and says what that says: it never assumes and never sends a tap twice. ==== */
  var HUBAPI = 'https://kj7dts-server.tail34c6a5.ts.net/aslhub', FAST = 3000, SLOW = 20000, LATE = 10000, OLD = 45000, LAG = 300000, MOST = 4;      // OLD = an answer older than this is not "now": the phone was asleep. LAG = how long AllStar's public page may still show the old links
  function going(s, l) { return !!s.last && has(s.last.nodes, l.node) && l.since <= s.last.at; }      // the hub has let go of it, it is only not off yet: such a link stays in its list, also as `up`
  function whole(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n > 0; }
  function canLink(n) { return whole(n) && n >= 2000 && n <= 2999999 && n !== 69784 && !(n >= 697840 && n <= 697849); }
  /* an answer this app does not fully understand is no answer */
  function clean(d) {
    if (!d || d.v !== 1 || !whole(Math.floor(d.now)) || typeof d.ready !== 'boolean' || !Array.isArray(d.links)) return null;
    function nums(a) { return Array.isArray(a) ? a.filter(whole) : []; }
    function word(x) { return /^[a-z]{1,20}$/.test(x) ? x : ''; }
    function call(x) { return typeof x === 'string' && /^[A-Z0-9]{3,8}$/.test(x) ? x : ''; }
    if (d.node !== undefined && !(whole(d.node) && ourNode(d.node))) return null;
    if (!d.links.every(function (l) { return l && whole(l.node) && (l.state === 'up' || l.state === 'connecting'); })) return null;
    var j = d.job, l = d.last;
    return { node: d.node || APP, you: call(d.you), now: d.now, ready: d.ready, why: word(d.why), ends: d.ends > 0 ? +d.ends : 0, keeps: Array.isArray(d.hours) && has(d.hours, 0), alone: d.alone === true,
      links: d.links.map(function (x) { var b = x.state !== 'up' && typeof x.back === 'number' && x.back >= 0; return { node: x.node, up: x.state === 'up', since: +x.since || 0, by: call(x.by), back: b, next: b ? x.back : 0 }; }),
      job: j && has(['checking', 'linking', 'done', 'refused'], j.state) ? { rid: String(j.rid), state: j.state, code: word(j.code), nodes: nums(j.nodes), at: +j.at || 0, by: call(j.by), tuned: whole(j.tuned) ? j.tuned : 0 } : null,
      last: l && word(l.code) ? { code: l.code, nodes: nums(l.nodes), at: +l.at || 0, by: call(l.by) } : null,
      onair: d.net && d.net.from > 0 && d.net.to > d.net.from ? { from: +d.net.from, to: +d.net.to, name: (typeof d.net.name === 'string' && d.net.name.trim().slice(0, 40)) || 'net' } : null };      // a net that will part these links for a while, or does now
  }
  /* env: {fetch, token(again), now, set, clear, online, visible, change, rid, tuned() = the node the app is on, name(node), node(n) = the hub's node: read it, or keep what /status said} so the tests can run it with a fake server and a fake clock */
  function Hub(env) {
    var h = { net: 'wait', st: null, at: 0, skew: 0, pend: null, note: null }, live = false, turn = 0, timer = 0, stop = null, asking = false, posts = 0;
    var line = Promise.resolve(), touched = 0, mine = null, gone = {}, spare = null;
    function limit(p) { return new Promise(function (ok, no) { var t = env.set(function () { no(new Error('late')); }, LATE); p.then(function (x) { env.clear(t); ok(x); }, function (e) { env.clear(t); no(e); }); }); }
    function send(path, body, again, ctl) {      // the token goes in the Authorization header and nowhere else
      var out = false;
      return limit(Promise.resolve().then(function () { return env.token(again); })).then(function (tok) {
        if (!tok || !live) throw new Error('nothing sent');
        out = true;
        var o = { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
        if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
        if (ctl) o.signal = ctl.signal;
        return limit(env.fetch(HUBAPI + path, o).then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { code: r.status, st: r.status < 300 ? clean(d) : null }; }); }));
      }).catch(function (e) { if (ctl) ctl.abort(); e.unsent = !out; throw e; });
    }
    function abort() { return root.AbortController ? new root.AbortController() : null; }
    function active() { var j = h.st && h.st.job; return !!j && (j.state === 'checking' || j.state === 'linking') && !(h.net !== 'ok' && env.now() - h.at > 90000); }
    function plan(ms) {      // env.pace(ms), if it is there, says how long to wait instead: the button of the PC app is there all day, the card only while he looks at it
      env.clear(timer); if (!live) return;
      if (ms === undefined) { ms = active() || h.pend || (h.st && h.st.links.some(function (l) { return going(h.st, l); })) ? FAST : SLOW; if (env.pace) ms = env.pace(ms); }
      timer = env.set(poll, ms);
    }
    function poll() {
      if (!live) return;
      if (asking || posts || !env.visible()) { plan(); return; }
      if (!env.online()) { h.net = 'nosignal'; env.change(); plan(); return; }
      var my = ++turn; asking = true; stop = abort();
      send('/status', null, false, stop).then(function (r) { return r.code === 401 && my === turn && live ? send('/status', null, true, stop = abort()) : r; }).then(function (r) {
        if (my !== turn || !live) return;
        if (r.st) took(r.st); else { h.net = r.code === 401 ? 'signin' : r.code === 403 ? 'denied' : 'lost'; }
      }, function () { if (my === turn && live) h.net = env.online() ? 'lost' : 'nosignal'; }).then(function () { if (my !== turn) return; asking = false; if (live) { env.change(); plan(); } });
    }
    function drop() { turn++; asking = false; if (stop) stop.abort(); stop = null; }      // an answer asked for before a tap says nothing about after it
    function on(n) { return h.st.links.some(function (l) { return l.node === n; }); }
    function took(st) {
      var p = h.pend, j = st.job;
      h.net = 'ok'; h.st = st; h.at = env.now(); if (env.node) env.node(st.node); if (Math.abs(st.now * 1000 - h.at - h.skew) > 2000) h.skew = st.now * 1000 - h.at;      // whole seconds and a slow answer must not move the end time to and fro
      if (st.links.length || active()) touched = h.at;
      if (j && spare && j.rid === spare.rid) spare = null;
      if (j && j.state === 'done' && mine && mine.leave && mine.rid === j.rid && !mine.told) { mine.told = true; if (env.left) env.left(st.links.map(function (l) { return l.node; })); }      // the hub took the app off its node, as he agreed
      if (!p || p.wait) return;
      if (p.kind === 'link') {
        h.pend = null;      // from here on the hub's own job is what counts
        if (!(j && j.rid === p.rid)) { if (!p.nodes.every(on)) { spare = { key: p.key, rid: p.rid, at: h.at }; h.note = { k: 'notgot', where: p.where }; } }
      } else if (p.kind === 'unlink') {
        if (!(p.all ? st.links.length : p.nodes.some(on)) && !(active() && (p.all || p.nodes.some(function (n) { return has(j.nodes, n); })))) h.pend = null;
        else if (p.lost || h.at - p.at > 12000) { h.pend = null; h.note = { k: 'unlinkfail', where: p.where }; }
      } else { h.pend = null; if (p.lost && (p.hours ? Math.abs(st.ends - st.now - p.hours * 3600) > 120 : st.ends > 0)) h.note = { k: 'extfail', where: p.where }; }
    }
    function act(p, path, body) {
      if (!live || (p.kind === 'link' && active()) || (h.pend && !(p.kind === 'unlink' && (h.pend.kind !== 'unlink' || h.pend.lost)))) return false;      // one thing at a time; only unlinking may cut in
      p.at = env.now(); p.wait = true; p.lost = false; h.pend = p; h.note = null; touched = p.at; drop(); posts++; env.clear(timer); env.change();
      line = line.then(function () { return send(path, body, false, abort()); }).then(function (r) {
        posts--; if (h.pend !== p) return;
        p.wait = false;
        if (r.st) { took(r.st); return; }
        if (r.code >= 400 && r.code < 500) {      // it said no, so nothing was done
          h.pend = null;
          if (r.code === 403) h.net = 'denied';
          else h.note = { k: r.code === 401 ? 'token' : r.code === 409 ? 'busy' : 'bad', where: p.where };
          if (r.code === 401) return limit(Promise.resolve().then(function () { return env.token(true); })).catch(function () { /* the next look will say so */ });
        } else p.lost = true;
      }, function (e) {
        posts--; if (h.pend !== p) return;
        p.wait = false;
        if (e.unsent) { h.pend = null; h.note = { k: 'nosend', where: p.where }; } else { p.lost = true; h.net = 'lost'; }
      }).then(function () { if (!live) return; env.change(); plan(h.net === 'wait' || h.note || (h.pend && h.pend.lost) ? 0 : undefined); });
      return true;
    }
    return {
      open: function () { live = true; h.net = 'wait'; h.st = null; h.note = null; h.pend = null; poll(); },
      close: function () { var j = h.st && h.st.job; if (j && !active()) gone[j.rid] = 1; live = false; env.clear(timer); drop(); h.pend = null; h.st = null; },
      look: function () { if (live && !asking && !posts) { env.clear(timer); poll(); } },
      wake: function () { if (live && (env.now() - h.at > FAST || !env.online())) this.look(); },
      link: function (nodes, hours, force, where, leave) {      // leave = he said yes to taking the app off its own node first
        nodes = nodes.filter(canLink); if (!nodes.length || nodes.length > MOST) return false;
        var key = JSON.stringify([nodes, hours, !!force, !!leave]), body, rid = spare && spare.key === key && env.now() - spare.at < 120000 ? spare.rid : env.rid();      // the hub may still get the lost one: the same id can't link twice
        if (h.st && h.st.job) gone[h.st.job.rid] = 1;
        delete gone[rid];
        body = { rid: rid, nodes: nodes, hours: hours, force: !!force }; if (leave) body.leave = true;
        if (!act({ kind: 'link', nodes: nodes, hours: hours, rid: rid, key: key, where: where }, '/link', body)) return false;
        mine = { rid: rid, nodes: nodes, hours: hours, where: where, force: !!force, leave: !!leave }; return true;
      },
      unlink: function (nodes, where) { if (h.st && h.st.job) gone[h.st.job.rid] = 1; if (mine) gone[mine.rid] = 1; return act({ kind: 'unlink', nodes: nodes || [], all: !nodes, where: where }, '/unlink', nodes ? { nodes: nodes } : { all: true }); },
      extend: function (hours) { return act({ kind: 'extend', nodes: [], hours: hours, where: 'hub' }, '/extend', { hours: hours }); },
      forget: function () { if (h.st && h.st.job) gone[h.st.job.rid] = 1; env.change(); },
      view: function () {
        var s = h.st, j = s && s.job, now = env.now(), node = s ? s.node : (env.node && env.node()) || APP;
        function other(x) { return s && x && s.you && x !== s.you ? x : ''; }      // only when it was the other one
        var v = { node: node, own: node !== APP, net: h.net === 'ok' && now - h.at > OLD ? 'old' : h.net, at: h.at, now: now, touched: touched, ready: !!s && s.ready, why: s ? s.why : '', links: {}, list: s ? s.links.map(function (l) { return l.node; }) : [],
          newest: s ? s.links.reduce(function (a, l) { return Math.max(a, l.since * 1000 - h.skew); }, 0) : 0, ends: s && s.ends ? s.ends * 1000 - h.skew : 0, keeps: !!s && s.keeps, alone: !!s && s.alone,
          open: !!s && s.keeps && !s.ends && s.links.some(function (l) { return !going(s, l); }), last: s && s.last ? { code: s.last.code, nodes: s.last.nodes, at: s.last.at * 1000 - h.skew, by: other(s.last.by) } : null, job: null, busy: active(), note: h.note, pend: null, tuned: env.tuned ? env.tuned() : 0 };
        if (s) s.links.forEach(function (l) { v.links[l.node] = { up: l.up, going: going(s, l), since: l.since * 1000 - h.skew, by: other(l.by), back: l.back, next: l.next ? l.next * 1000 - h.skew : 0 }; });
        v.onair = s && s.onair ? { from: s.onair.from * 1000 - h.skew, to: s.onair.to * 1000 - h.skew, name: s.onair.name } : null;
        v.you = s ? s.you : '';      // patchboard: whose sign-in the hub sees
        if (h.pend) v.pend = { kind: h.pend.kind, nodes: h.pend.nodes, all: !!h.pend.all, where: h.pend.where, lost: h.pend.lost, slow: now - h.pend.at > 5000 };
        if (j && (active() || (j.state === 'refused' && !gone[j.rid] && ((mine && mine.rid === j.rid) || (s.now - j.at < 120 && !has(['tuned', 'unknown', 'net'], j.code)))))) {
          var my = mine && mine.rid === j.rid ? mine : null;
          v.job = { state: j.state, code: j.code, nodes: j.nodes, at: j.at * 1000 - h.skew, by: other(j.by), mine: !!my, hours: my ? my.hours : 0, force: !!my && my.force, leave: !!my && my.leave, app: j.code === 'tuned' ? j.tuned || v.tuned : 0, who: j.code !== 'tuned' ? '' : (j.tuned || v.tuned) && env.name ? env.name(j.tuned || v.tuned) : 'another node', where: my ? my.where : has(j.nodes, GRIZ) && has(j.nodes, CORB) ? 'pair' : 'hub' };
        }
        return v;
      }
    };
  }

  /* ---- words for the hub ---- */
  var REFUSE = {
    joined: 'Already joined another way, so nothing was linked.',
    /* the hub's loop guard (12-26). Only 'loop' is proof; the others must not claim one */
    loop: 'Audio loop there right now. Nothing was linked.', doubt: 'Possible loop, so nothing was linked. Try again in 2 minutes.',
    keyed: 'Both sides were on the air at once, so nothing was linked. Try again in 2 minutes.', toobig: 'Too many nodes there to check for a loop. Nothing was linked.',
    pause: 'Your hub is waiting after the last try. Nothing was linked. Try again in 2 minutes.',
    unknown: 'Not every node could be read, so there may already be another way between them. Two ways make an echo that can lock up repeaters.',
    net: 'A net is using both systems right now. A link here could keep it from connecting, so nothing was linked.',
    tuned: 'Your node can\u2019t do both. Nothing was linked.',
    badnode: 'That node number can\u2019t be linked.', blocked: 'That node is on your do-not-link list.',
    full: 'Your hub holds ' + MOST + ' nodes at most. Remove one first.', cap: 'That is a lot of links in 10 minutes. Wait a few minutes, then try again.',
    off: 'Your hub is switched off. Nothing was linked.', asterisk: 'Your node isn\u2019t running. Nothing was linked.', unregistered: 'AllStar doesn\u2019t see your node right now. Nothing was linked.',
    noanswer: 'A node didn\u2019t accept the link within 30 seconds. Nothing from this try was left linked.'
  };
  var GUARD = ['loop', 'doubt', 'keyed', 'toobig', 'pause'];      // after these no phone code to link them either: that way nothing checks for a loop
  var NOTE = {
    token: 'Your sign-in had run out, so your hub did nothing. It is fresh again: tap once more.', busy: 'Your hub is already working on another link. Wait for it to finish.',
    bad: 'Your hub didn\u2019t accept that. Nothing was changed.', nosend: 'That tap didn\u2019t go out. Nothing was changed.', notgot: 'Your hub didn\u2019t get that tap. Nothing new was linked.',
    unlinkfail: 'Unlinking didn\u2019t go through. Still linked. Try again.', extfail: 'The time wasn\u2019t changed. Try again.'
  };
  var DOWN = { off: ['Switched off', 'It is turned off on your server, so it links nothing.'], asterisk: ['Not running', 'Your node isn\u2019t running on your server.'],
    unregistered: ['AllStar doesn\u2019t see it', 'Your node isn\u2019t signed in to AllStar right now.'], starting: ['Starting up', 'Give it a minute.'], '': ['Not ready', 'It can\u2019t link anything right now.'] };
  var AWAY = { wait: ['Asking your hub\u2026', ''], old: ['Asking your hub again\u2026', ''], lost: ['Can\u2019t reach it', 'Your hub isn\u2019t answering. Any links it has end by themselves when their time is up.'],
    nosignal: ['No signal', 'This needs the internet.'], signin: ['Sign in again', 'Your sign-in has run out. Sign out of the app and in again.'], denied: ['Not allowed', 'This sign-in can\u2019t use the hub.'] };
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function left(ends, now, own) {      // own = a hub on its own node: it also ends after 30 minutes with nobody talking
    var m = Math.ceil((ends - now) / 60000), h = Math.floor(m / 60), q = own ? ', or after 30 quiet minutes.' : '.';
    if (m <= 0) return { t: 'Time is up. Your hub is dropping its links.', at: 'Time is up. Your hub is dropping its links.', low: true };
    return { at: 'Ends at ' + clock(ends) + q, t: 'Ends at ' + clock(ends) + ' (' + (h ? h + ' h ' : '') + (h && !(m % 60) ? '' : m % 60 + ' min ') + 'left)' + q, low: m <= 15 };
  }
  /* when it ends, for the card. open = it stays until somebody unlinks. Quiet minutes: on an older hub they end every link, on this one only one node that is left over.
     pair = only for the card of these two. While one of them is to come back they are not linked, and nothing says so */
  function until(H, pair) {
    var bk = H.open && backs(H, pair || H.list).length; if (bk && pair) return null;
    if (H.open) { var t = H.alone ? 'Ends after 30 quiet minutes.' : bk ? 'Ends when you unlink.' : 'Linked until you unlink.'; return { t: t, at: t, low: false }; }
    return H.ends ? left(H.ends, H.now, H.own && (!H.keeps || H.alone)) : null;
  }
  function next(H, a) {      // of the links that are to come back: when the hub tries, '' = right now
    var t = Math.min.apply(null, a.map(function (n) { return H.links[n].next; })); return t > H.now ? clock(t) : '';
  }
  /* a net that joins the two systems by itself: the hub steps aside for it. '' = none. a = the name of the one that waits for its end */
  function netWords(H, a) {
    var n = H.onair; if (!n || H.net !== 'ok') return '';
    if (n.from > H.now) return 'Pauses at ' + clock(n.from) + ' for the ' + n.name + ', then links again.';
    return a ? a + ' is paused for the ' + n.name + '. Your hub links it again at about ' + clock(n.to) + '.' : '';
  }
  function backs(H, a) { return a.filter(function (n) { return H.links[n] && H.links[n].back; }); }
  function pairOn(H) { return !!(H.links[GRIZ] && H.links[CORB]); }
  function whoLinked(H) { var a = H.links[GRIZ].by, b = H.links[CORB].by; return a && a === b ? [a + ' linked them.'] : [].concat(a ? a + ' linked Grizzly.' : [], b ? b + ' linked Corbett.' : []); }
  function need(H) { return [GRIZ, CORB].filter(function (n) { return !H.links[n]; }); }

  /* The top card: v = what AllStar's public page proves (check), H = the hub's own answer (view), both or either may be missing.
     btn: 'link' | 'unlink' | 'stop' | 'force' | 'leave' | ''. listen: offer "Listen here". end: when it ends; the minutes left are not in the words, a screen reader would read them all again each minute. A phone link code (*3) comes out only when the hub is known not to be in the way. */
  function top(v, H) {
    if (v && v.hub && v.s === 'free') v = { s: 'unknown', why: 'ours', hub: true, ours: v.ours, g: [], c: [], at: v.at };      // our own node on both sides is never "not linked"
    var ND = H.own ? 'Your link node' : 'Your node', nd = H.own ? 'your link node' : 'your node', KEEPS = H.own ? 'The app stays free: change channel or close it, the link stays on.' : 'Leaving AllStar or closing the app keeps the link.';
    var ok = H.net === 'ok', w = v ? words(v) : null, p = H.pend, j = H.job, on = pairOn(H), soon = H.now - Math.max(H.touched, !H.list.length ? 0 : H.ends ? Math.min(H.ends, H.now) : H.now) < LAG;
    /* no phone code while the hub has other nodes on it, nor for five minutes after it let go for a loop or what may be one: by phone nothing checks, and AllStar's page can be older than the loop */
    var risky = H.list.length > 1 || (!!H.last && has(GUARD, H.last.code) && H.now - H.last.at < LAG);
    function till(c) { c.end = H.ends; if (H.open) c.open = true; return c; }
    function card(cls, head, say, btn) { return { cls: cls, head: head, say: say, btn: btn || '', label: '', code: '', act: '', v: false }; }
    function plain(btn) { var o = { v: true, btn: btn || '' }; Object.keys(w).forEach(function (k) { o[k] = w[k]; }); return o; }
    function bare(o) { o.code = o.label = o.act = ''; return o; }
    /* 12-26: AllStar's site began to send a header that no browser accepts, so the app could read no node at all. A page that can't be read says nothing for or
       against. The hub reads the same page from the server and links only on its own proof, so then the button is there and the hub decides. Never a phone code: by
       phone nothing checks. Anything SEEN that speaks against it (one-way, private, our own node) still means no button. */
    var blind = ok && H.own && H.ready && !H.busy && !p && !!v && v.s === 'unknown' && !v.hub && has(['silent', 'busy'], v.why) && H.list.length + need(H).length <= MOST;
    function unread() { return card('', 'Not linked by your hub', ['The app can\u2019t read AllStar\u2019s page. Your hub checks for a loop, then links.'], 'link'); }
    if (p && p.kind === 'unlink' && (p.where === 'pair' || (on && (p.all || p.nodes.some(function (n) { return n === GRIZ || n === CORB; }))))) {
      return p.lost ? till(card('warn', 'Not sure it unlinked', ['The app lost contact with your hub. It is asking again.'], 'unlink')) : card('', 'Unlinking\u2026', p.slow ? ['Your hub is slow to answer. Still waiting.'] : []);
    }
    if (p && p.kind === 'link' && p.where === 'pair' && p.lost) return card('warn', 'Not sure it linked', ['The app lost contact with your hub right after your tap. It is asking again.', 'Don\u2019t link them by phone until it answers.'], 'stop');
    var bk = on ? backs(H, [GRIZ, CORB]) : [], bn = join(bk.map(function (n) { return n === GRIZ ? 'Grizzly' : 'Corbett'; }));
    if (H.net === 'old' && !p && (on || (H.busy && j && j.where === 'pair'))) return card('', 'Checking\u2026', [(on && !bk.length ? ND + ' linked them when the app last looked, at ' + clock(H.at) + '. ' : '') + 'The app is asking your hub again.'], 'unlink');
    if (H.busy && j && j.where === 'pair') {
      if (!ok) return card('warn', 'Lost contact with your hub', ['It was still working on the link. The app is asking again.', 'Don\u2019t link them by phone until it answers.'], 'stop');
      var who = j.by ? [j.by + ' is linking them.'] : [];
      return j.state === 'checking' ? card('', 'Checking for a loop\u2026', who.concat(['Your hub makes sure they aren\u2019t already joined another way.']), 'stop') : card('', 'Linking\u2026', who.concat(['Usually under 20 seconds.']), 'stop');
    }
    if (p && p.kind === 'link' && p.where === 'pair') return card('', 'Asking your hub\u2026', p.slow ? ['Your hub is slow to answer. Still waiting.'] : [], 'stop');
    if (on && ok) {
      if (H.links[GRIZ].going || H.links[CORB].going) return card('', 'Unlinking\u2026', ['Your hub is dropping the link.']);
      if (bk.length === 1 && H.onair && H.onair.from <= H.now) return till(card('', 'Paused for a net', [netWords(H, bn)], 'unlink'));
      if (bk.length) return till(card('warn', 'Coming back', [bn + ' dropped off. Your hub ' + (next(H, bk) ? 'links ' + (bk.length > 1 ? 'them' : 'it') + ' again by itself, next try at ' + next(H, bk) + '.' : 'is linking ' + (bk.length > 1 ? 'them' : 'it') + ' again now.')], 'unlink'));
      if (!H.links[GRIZ].up || !H.links[CORB].up) return till(card('warn', 'Not linked yet', [ND + ' is still trying to reach ' + join([GRIZ, CORB].filter(function (n) { return !H.links[n].up; }).map(function (n) { return n === GRIZ ? 'Grizzly' : 'Corbett'; })) + '.'], 'unlink'));
      if (v && has(['direct', 'hubs', 'twice'], v.s)) return card('warn', 'Linked twice: audio loop', [ND + ' links them, and they are linked ' + (v.s === 'hubs' ? 'through the hubs' : 'directly') + ' too. That can echo or lock up both repeaters.', 'Unlink ' + nd + ' now.'], 'unlink');
      var here = H.links[H.tuned], c = till(card('ok', 'Linked by ' + nd, ['Talk on either one and you are heard on both.' + (here ? ' The app is on ' + (H.tuned === GRIZ ? 'Grizzly' : H.tuned === CORB ? 'Corbett' : 'them') + ' now.' : '')].concat(whoLinked(H), netWords(H) || [], KEEPS), 'unlink'));
      c.listen = !here; return c;
    }
    if (bk.length && !(v && v.at > H.at + LAG) && !(H.ends && H.now > H.ends + 60000)) return till(card('warn', 'Can\u2019t tell if they are linked', [bn + ' had dropped off at ' + clock(H.at) + ', and your hub was going to link ' + (bk.length > 1 ? 'them' : 'it') + ' again. The app can\u2019t reach your hub now.', 'Don\u2019t link them by phone.']));
    if (on && !(v && v.at > H.at + LAG) && !(H.ends && H.now > H.ends + 60000)) return till(card('warn', 'Linked by ' + nd + ' at ' + clock(H.at), ['The app can\u2019t reach your hub now, so this may have changed.'], ''));
    if (!ok && v && v.hub && v.s === 'unknown') return card('warn', 'Can\u2019t tell if they are linked', ['AllStar shows ' + nd + ' on both, so they may be joined already. The app can\u2019t reach your hub to be sure.', 'Don\u2019t link them by phone.']);
    if (ok && j && j.state === 'refused' && j.where === 'pair') {
      if (j.code === 'unknown') { if (!v || v.s === 'free' || v.s === 'unknown') return card('warn', 'Can\u2019t tell if this would make a loop', [REFUSE.unknown], j.mine ? 'force' : ''); }
      else if (j.code === 'net') { if (!v || v.s === 'free' || v.s === 'unknown') return card('warn', 'A net is on', [REFUSE.net], j.mine ? 'force' : ''); }
      else if (j.code === 'tuned') { if (!v || v.s === 'free' || v.s === 'unknown') return card('warn', 'Your app is on ' + j.who, [REFUSE.tuned], j.mine ? 'leave' : ''); }
      else if (j.code === 'joined') { if (!v || v.at < j.at + 60000) return card('warn', 'Already joined another way', ['Linking again would make an audio loop.']); }
      else { var o = blind ? unread() : v && v.s === 'free' ? plain(H.ready ? 'link' : '') : w ? plain() : card('', 'Not linked by ' + nd, []); o.cls = 'warn'; o.say = [REFUSE[j.code] || 'Your hub said no. Nothing was linked.'].concat(o.say); return H.list.length > 1 || (o.act === 'link' && (risky || has(GUARD, j.code))) ? bare(o) : o; }
    }
    if (!v) return null;
    if (v.s === 'free') {
      /* AllStar's page runs behind. While the hub has, or may have, a hand in it, an older "not linked" proves nothing */
      if (ok ? H.list.length > 1 && v.at < H.newest + LAG : soon || H.busy || p) return card('warn', 'Can\u2019t tell if they are linked', [ok ? 'Your hub just linked other nodes, and AllStar\u2019s page can be a few minutes behind.' : 'Your hub had links or was just used, and the app can\u2019t reach it now.', 'So the app won\u2019t help link them until it can tell.']);
      /* a hub on its own node has two people: the other one may have linked them minutes ago, and this page never saw it. Without the hub's answer: no "not linked", no code */
      if (!ok && H.own) return H.net === 'wait' || H.net === 'old' ? card('', 'Checking\u2026', ['The app is asking your hub.']) : card('warn', 'Can\u2019t tell if they are linked', ['AllStar\u2019s page shows them apart, but it can be a few minutes behind. The app can\u2019t ask your hub, which may be linking them.', 'Don\u2019t link them by phone until it answers.']);
      if (!ok) return H.net === 'old' ? bare(plain()) : plain();
      if (H.busy || p) return bare(plain());
      if (!H.ready) return risky ? bare(plain()) : plain();
      if (H.list.length + need(H).length > MOST) { var f = plain(); f.say = f.say.concat(['Your hub is full. Remove a node below first.']); return f; }
      return risky ? bare(plain('link')) : plain('link');
    }
    if (blind) return unread();
    if (ok && v.s === 'unknown' && v.why === 'ours') {
      if (H.list.length > 1) return card('warn', 'Can\u2019t tell if they are linked', ['Your hub is in the middle, and its links can\u2019t be followed from here. See your link hub below.']);
      if (H.last && has(H.last.nodes, GRIZ) && has(H.last.nodes, CORB) && H.now - H.last.at < LAG) return card('', ND + ' let go of them', [(H.last.by ? H.last.by + ' unlinked them at ' : 'That was at ') + clock(H.last.at) + '. AllStar\u2019s page can be a few minutes behind. The app looks again by itself.']);
    }
    if (ok && v.s === 'unknown' && v.hub) return card('warn', 'Can\u2019t tell if they are linked', ['AllStar shows ' + nd + ' on both, but your hub isn\u2019t linking them now. AllStar\u2019s page can be a few minutes behind. The app looks again by itself.']);
    return H.busy ? bare(plain()) : plain();
  }
  /* ==== the question before AllStar is tuned. His node is the app's node: while it links others, tuning it to some other node undoes that.
     ask(node, go, auto): true = it has taken the tune over, and calls go() at most once, later; false = nothing to ask, tune now.
     node 0 = he leaves AllStar or taps something on another network: never asked, and a tune still waiting is forgotten.
     Never in the way: no answer in 3 s, no hub, an answer it can't read, no signal = go. With no hub it doesn't even ask for the next minute.
     No answer in 3 s is only slow: the look runs on ('late'), and if the relay had to refuse the tune he is asked then.
     auto = the app itself wants to go back to its last node. That is no reason to ask him or to undo a link: it is left out. ==== */
  function linked(v) {      // what the hub links. On the older hub: what a tune would undo: everything the hub lists, also what it is just dropping (it has no end any more, but the relay still refuses to tune). The app's own link is never in that list
    var a = v.net === 'ok' ? v.list.filter(function (n) { return !(v.links[n] && v.links[n].back); }) : [];      // one that is still to come back carries no voice
    if (v.net === 'ok' && v.busy && v.job && v.job.state === 'linking') v.job.nodes.forEach(function (n) { if (!has(a, n)) a.push(n); });
    return a;
  }
  function undone(v) { return v.own ? [] : linked(v); }      // a hub on a node of its own is not in the way of any tune
  function Gate(env) {      // env as for Hub, and show(state | null), note(kind, state), can() = the app can tune now. If it has them: hold(state | '') = no talking meanwhile, retune(node), saw(view)
    var q = null, miss = -1e15, e2 = {}, hub;
    Object.keys(env).forEach(function (k) { e2[k] = env[k]; }); e2.change = step; hub = Hub(e2);
    function hold() { if (env.hold) env.hold(q && q.at !== 'late' ? q.at : ''); }
    function tune(x, node) { if (env.retune) env.retune(node); else if (node === x.node) x.go(); }
    function end(go) { var x = q; q = null; env.clear(x.t); hub.close(); hold(); if (x.at === 'ask' || x.at === 'drop') env.show(null); if (go) { if (x.late) tune(x, x.node); else x.go(); } }
    function late() { var x = q; q = null; hold(); x.go(); if (q) return; q = x; x.at = 'late'; x.late = true; x.sent = env.now(); }      // the tune goes out, the look goes on
    function step() {
      if (!q) return;
      var v = hub.view(), on = undone(v), x = q;
      if (env.saw && v.net === 'ok') env.saw(v);
      if (q.at === 'look' || q.at === 'late') {
        if (v.net === 'wait') return;
        if (v.net !== 'ok') { miss = env.now(); end(!q.late); return; }
        if (!on.length || has(on, q.node)) { end(!q.late); return; }
        q.on = on; env.clear(q.t); if (q.auto) { end(false); if (x.late) tune(x, 0); env.note('auto', x); return; }
        if (q.late && !env.can()) { if (env.now() - q.sent < 20000) q.t = env.set(step, 1000); else { end(false); env.note('refused', x); } return; }      // still changing network
        q.at = 'ask'; hold();
      } else {
        if (on.length) q.on = on;
        if (q.at === 'drop' && v.net === 'ok' && !on.length) { end(true); return; }
        if (q.at === 'drop' && v.note) { q.at = 'ask'; q.bad = true; hold(); }
      }
      env.show({ at: q.at, node: q.node, on: q.on, bad: q.bad, lost: !!(v.pend && (v.pend.lost || v.pend.slow)) });
    }
    return {
      ask: function (node, go, auto) {
        if (q && q.at !== 'look' && q.at !== 'late') { if (auto) return true; if (!node) return false; }      // he is being asked right now
        if (q) end(false);      // the newest tap counts
        if (!node || !env.online() || env.now() - miss < 60000) return false;
        q = { at: 'look', node: node, go: go, auto: !!auto, on: [], bad: false, late: false, was: env.tuned ? env.tuned() : 0 }; q.t = env.set(late, 3000);
        hold(); hub.open(); return true;
      },
      yes: function () {
        if (!q || q.at !== 'ask') return;
        if (!env.can()) { env.note('cant', q); return; }      // never unlink for a switch that can't follow
        var v = hub.view(); if (v.net === 'ok' && !undone(v).length) { end(true); return; }
        q.at = 'drop'; q.bad = false; hold(); if (!hub.unlink(null, 'gate')) { q.at = 'ask'; q.bad = true; hold(); step(); }
      },
      no: function () {
        if (!q) return; var x = q, back = has(x.on, x.was) ? x.was : 0; end(false);
        if (x.late && x.at === 'ask') { tune(x, back); env.note(back ? 'back' : 'none', x); }      // asked late: the app had left its node already
        else env.note(x.at === 'drop' ? 'left' : 'kept', x);
      }
    };
  }
  /* ==== what his node links, for the words on the Talk screen: where his voice goes, and why another node was refused. saw() takes every answer
     the card or the question gets; ask(node) looks itself when the last one is old -> {nodes: the others, sure} or null = nothing, or nobody knows. ==== */
  function Held(env) {      // env as for Hub, and held() = it changed
    var last = null, off = -1e15, no = false, going = null, done = null, t = 0, e2 = {}, hub;
    Object.keys(env).forEach(function (k) { e2[k] = env[k]; }); hub = Hub(e2);
    e2.change = function () { var v = hub.view(); if (!done || v.net === 'wait') return; if (v.net === 'ok') me.saw(v); else { off = env.now(); no = v.net === 'denied'; } over(); };
    function over() { var f = done; done = null; env.clear(t); hub.close(); if (f) f(); }
    var me = {
      saw: function (v) { var was = last && last.list.join(); off = -1e15; last = { list: linked(v), ends: v.ends, at: v.at }; if (was !== last.list.join() && env.held) env.held(); },
      list: function () { return last && !(last.ends && env.now() > last.ends + 60000) ? last.list : []; },
      known: function (node, within) { var l = last && env.now() - last.at >= (within || Infinity) ? [] : me.list(), o = l.filter(function (n) { return n !== node; }); return has(l, node) && o.length ? { nodes: o, sure: env.now() - last.at <= OLD } : null; },      // asks nobody
      ask: function (node, first) {      // first = a page that doesn't know the hub yet: nobody waits for this one, so it may take its time, and a lost answer is no reason to wait 10 minutes
        function out() { return me.known(node); }
        if ((last && env.now() - last.at <= OLD) || !env.online() || env.now() - off < (first && !no ? 30000 : me.list().length ? 50000 : 600000)) return Promise.resolve(out());
        if (!going) going = new Promise(function (ok) { done = ok; t = env.set(over, first ? 2 * LATE : 3000); hub.open(); }).then(function () { going = null; });
        return going.then(out);
      }
    };
    return me;
  }
  function allowed(call) { return has(WHO, String(call || '').toUpperCase()); }
  function first(call) { return String(call || '').toUpperCase() === WHO[0]; }      // the only one the older hub knows

  root.HoldenGriz = { check: check, look: look, patient: patient, words: words, allowed: allowed, hub: Hub, top: top, clean: clean, canLink: canLink, left: left, until: until, gate: Gate, holds: Held, page: null, before: function () { return false; }, button: function () {}, close: function () {} };
  /* patchboard: the words, times and address for the patch board (patchboard.js), so there is one set of them. LAST is added below */
  root.HoldenGriz.say = { api: HUBAPI, REFUSE: REFUSE, NOTE: NOTE, DOWN: DOWN, AWAY: AWAY, clock: clock, choices: choices, usual: usual, hrs: hrs, net: netWords };
  if (!root.document) return;

  /* ==== the screen ==== */
  var doc = root.document, box = null, E = {}, S = null, timer = 0, H = null, token = null, NAME = {};
  NAME[GRIZ] = 'Grizzly 147.040'; NAME[CORB] = 'Corbett 145.410'; NAME[KHUB] = 'K7RPT hub'; NAME[JHUB] = 'N7LF hub';
  var CSS = [
    '#griz{position:fixed;left:0;right:0;top:0;bottom:0;z-index:44;background:var(--bg);display:flex;flex-direction:column}#griz[hidden],#griz [hidden]{display:none}',
    '.gzb{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:10px 16px calc(24px + var(--sab))}.gzb>*{max-width:560px;margin-left:auto;margin-right:auto}',
    '.gzback{flex:none;width:48px;height:48px;margin-left:-10px;border:0;background:none;color:var(--sky);font-size:36px;font-weight:700;line-height:1;padding:0 0 4px}',
    '.gzgo{display:block;width:100%;min-height:64px;margin:10px 0 4px;padding:10px 14px;border:2px solid var(--bd2,var(--bd));border-radius:14px;background:var(--panel2);text-align:left;overflow-wrap:anywhere}',
    '.gzgo b{display:block;font-size:20px;line-height:1.2;color:var(--sky)}.gzgo span{display:block;font-size:15px;line-height:1.3;color:var(--mut)}',
    '.gzc{padding:14px;border:2px solid var(--bd2,var(--bd));border-radius:14px;background:var(--panel)}.gzc.ok{border-color:var(--green)}.gzc.warn{border-color:var(--amber)}',
    '.gzc h3{margin:0;font-size:25px;line-height:1.15;overflow-wrap:anywhere}.gzc.ok h3{color:var(--green)}.gzc.warn h3{color:var(--amber)}.gzc h3:focus,#gzh:focus{outline:none}',
    '.gzt{margin:22px auto 8px;font-size:19px;line-height:1.2;font-weight:800}.gzb>.gzt:first-child{margin-top:4px}',
    '#griz p{margin:8px auto;font-size:18px;line-height:1.35;overflow-wrap:anywhere}#griz p.m,.gzn{font-size:16px;color:var(--mut)}.gzn{padding:8px 0}#griz p.w{color:var(--amber);font-weight:700}',
    '#griz .gzw{display:block;width:100%;min-height:56px;margin:12px auto 0;font-size:18px}#griz a.gzw{display:grid;place-items:center;box-sizing:border-box;border:2px solid var(--green);border-radius:12px;color:var(--green);font-weight:800;text-decoration:none}',
    '#griz .gzbig{min-height:64px;font-size:22px}#griz .gzred{border:2px solid var(--red);color:var(--tx)}#griz button:disabled{opacity:.55}',
    '.gzl{margin:10px 0 0;padding:0;list-style:none}.gzl li{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--bd)}.gzl div{flex:1 1 auto;min-width:0;font-size:18px;font-weight:700;line-height:1.25;overflow-wrap:anywhere}',
    '.gzl small{display:block;font-size:15px;font-weight:400;color:var(--mut)}#griz .gzl .b{flex:none;padding:10px 12px}',
    '.gzhr{margin:12px 0 0;padding:0;border:0;min-width:0}.gzhr legend{padding:0;margin-bottom:6px;font-size:16px;color:var(--mut)}.gzhr>div{display:flex;gap:8px}.gzhr label,#griz .gzhr .b{position:relative;flex:1 1 0;min-width:0;min-height:52px;padding:4px;display:grid;place-items:center;border:2px solid var(--bd2,var(--bd));border-radius:12px;font-size:17px;font-weight:700;text-align:center}',
    '.gzhr>div{flex-wrap:wrap}#griz .gzhr [data-u]{flex-basis:100%}',
    '.gzhr input{position:absolute;opacity:0;width:100%;height:100%;margin:0}.gzhr label.on{border-color:var(--sky);background:var(--panel2);color:var(--sky)}.gzhr label:focus-within{outline:3px solid var(--sky);outline-offset:2px}',
    '#gzq{display:block;box-sizing:border-box;width:100%;min-height:52px;margin:6px 0 0;padding:8px 12px;font-size:18px}.gzadd>label{display:block;font-size:18px;font-weight:700}.gzadd{margin-top:12px;padding-top:12px;border-top:1px solid var(--bd)}',
    '.gzd{margin:12px auto 0}.gzd summary{min-height:48px;display:flex;align-items:center;gap:8px;font-size:18px;font-weight:700;color:var(--sky);cursor:pointer;list-style:none}.gzd summary::-webkit-details-marker{display:none}.gzd summary:before{content:"\\203A";font-size:26px;width:16px}.gzd[open] summary:before{transform:rotate(90deg)}',
    '.gzs{margin:14px auto 0;padding:0;list-style:none;counter-reset:s}.gzs li{counter-increment:s;padding:10px 0 10px 34px;border-top:1px solid var(--bd);position:relative;font-size:18px;line-height:1.35}',
    '#gzask{position:fixed;left:0;right:0;top:0;bottom:0;z-index:97;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px;overflow-y:auto}#gzask .gzc{width:100%;max-width:420px;margin:auto;box-sizing:border-box}',
    '#gzask p{margin:10px 0 0;font-size:18px;line-height:1.35;overflow-wrap:anywhere}#gzask p.w{color:var(--amber);font-weight:700}#gzask .gzw{display:block;width:100%;min-height:60px;margin:14px 0 0;font-size:19px}#gzask .gzred{border:2px solid var(--red);color:var(--tx)}',
    '.gzs li:before{content:counter(s);position:absolute;left:4px;font-weight:800;color:var(--sky)}.gzs b{display:block;font-family:var(--mono);font-size:clamp(32px,10vw,44px);line-height:1.15}'].join('\n');
  function add(host, tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; if (host) host.appendChild(e); return e; }
  function btn(host, cls, text, go, key) { var b = add(host, 'button', 'b gzw' + (cls ? ' ' + cls : ''), text); b.onclick = go; if (key) b.dataset.k = key; return b; }
  function put(e, t) { if (e.textContent !== t) e.textContent = t; }      // written only when it changes: a screen reader hears it once
  function focus(e) { try { e.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } }
  function online() { return root.navigator.onLine !== false; }
  function spell(code) { return code.replace('*', 'star ').replace(/\d/g, '$& ').trim(); }
  function name(n) { return NAME[n] || 'Node ' + n; }
  function plain(n) { return n === GRIZ ? 'Grizzly' : n === CORB ? 'Corbett' : NAME[n] || page('name', n) || 'node ' + n; }      // inside a sentence
  function page(what, x) { var P = root.HoldenGriz.page; return P && P[what] ? P[what](x) : null; }      // what index.html lends us: {call, token, tuned, name, can, note, listen}
  function where() { return page('where') || 'Find, Link repeaters'; }      // a computer and the PC app have no Find
  function hrs(h) { return h ? h + (h === 1 ? ' hour' : ' hours') : 'Until I unlink'; }
  function usual(h) { return h.keeps ? 0 : 4; }      // what is on when he is asked how long
  function choices(h) { return h.keeps ? [1, 4, 12, 0] : [1, 4, 12]; }

  function readPage(node, on) {      // AllStar's own page about the two repeaters. on() = somebody still wants to know
    var ask = patient(root.HoldenASL, node, on, 1200);
    return check(function (n) { return on() ? ask(n) : Promise.resolve(null); }).catch(function () { return { s: 'unknown', why: 'silent', g: [], c: [] }; });
  }
  function run() {
    if (!S) return; if (!S.busy) S.node = hubNode();      // whose node it is decides what counts as a way round
    if (S.busy || !online() || !root.HoldenASL) { paint(); return; }
    var my = S; S.busy = true; S.tried = Date.now(); paint();
    readPage(my.node, function () { return S === my; }).then(function (v) { if (S !== my) return; S.busy = false; if (S.node !== hubNode()) { run(); return; } v.at = S.tried; S.v = v; S.at = Date.now(); paint(); });      // v.at = when it was asked: nothing later is in it
  }
  function fresh() { return S.v && online() && Date.now() - S.at < HOLD; }      // an old answer must not leave a link code on the screen
  function step(u, text, code) { var l = add(u, 'li', '', text), b; if (code) { b = add(l, 'b', '', code); b.setAttribute('aria-hidden', 'true'); add(l, 'span', 'sr', spell(code)); } return l; }

  /* how long: 1, 4 or 12 hours, or until he unlinks. go = the button whose words follow the choice. The hub never shortens the time it already has, so then the words say that time */
  function longer(h) { return !h.list.length || !S.hours ? '' : h.open ? 'you unlink' : h.ends > h.now + S.hours * 3600000 ? clock(h.ends) : ''; }
  function hours(host, legend, go) {
    var f = add(host, 'fieldset', 'gzhr'), d, more = add(host, 'p', 'gzm'); add(f, 'legend', '', legend); d = add(f, 'div'); more.setAttribute('role', 'status');
    function mark() { Array.prototype.forEach.call(d.children, function (l) { l.className = l.firstChild.checked ? 'on' : ''; }); var t = longer(H.view()); go().textContent = !S.hours || t === 'you unlink' ? 'Link until I unlink' : t ? 'Link until ' + t : 'Link for ' + hrs(S.hours); put(more, t ? 'Your hub already runs until ' + t + ', and linking doesn\u2019t shorten that. To end sooner, change the time after linking.' : ''); more.hidden = !t; }
    choices(H.view()).forEach(function (h) { var l = add(d, 'label'), i = add(l, 'input'); i.type = 'radio'; i.name = 'gzhours'; i.checked = S.hours === h; i.dataset.k = 'h' + h; if (!h) l.dataset.u = '1'; l.appendChild(doc.createTextNode(hrs(h))); i.onchange = function () { S.hours = h; mark(); }; });
    return mark;
  }
  /* a repaint takes the button away he is on: put him back on the same one, else on the card's first line */
  function keep(host, draw) {
    var had = host.contains(doc.activeElement), k = had && doc.activeElement.dataset.k, e;
    draw(); if (!had) return;
    e = k && host.querySelector('[data-k="' + k + '"]'); focus(e && !e.disabled ? e : host.querySelector('h3') || E.h);
  }

  function paint() {
    if (!S) return;
    if (S.v && !S.busy && S.node !== hubNode()) { S.v = null; run(); return; }      // the hub has moved: read AllStar's page again with that in mind (its answers are kept 45 s)
    var now = Date.now(), wait = Math.max(0, Math.ceil((S.tried + AGAIN - now) / 1000)), h = H.view(), v = fresh() ? S.v : null, o = top(v, h), ready = h.net === 'ok' && h.ready;
    if (h.net === 'ok') holds().saw(h);
    if (h.net === 'denied' && !first(page('call'))) { hubNode(APP); var gone = doc.querySelector('.gzgo[data-fk="griz"]'); page('shield'); back(); if (gone) gone.remove(); return; }      // not for him (any more)
    put(E.again, S.busy ? 'Checking\u2026' : wait ? 'Check again in ' + wait + ' s' : 'Check again'); E.again.disabled = S.busy || !online() || !!wait;
    if (S.ask && !(o && o.btn === 'link')) S.ask = false;
    paintPair(o, h); paintPhone(o, h, ready); paintHub(h, ready); paintAdd(h, ready);
  }
  function paintPair(o, h) {
    var l = o && (o.end || o.open) ? until(h, [GRIZ, CORB]) : null, c = E.card, key; if (o) { delete o.end; delete o.open; }
    key = JSON.stringify([o, l && l.at, o && o.v ? S.at : 0, S.busy && !o, online(), S.ask, h.note, S.ask && [h.list, longer(h)]]);
    if (key !== S.key) { S.key = key; drawPair(o, h, l, c); }
    if (E.ends && l) { put(E.ends, l.t); E.ends.className = l.low ? 'w' : ''; }      // the minutes left, in place
  }
  function drawPair(o, h, l, c) {
    keep(c, function () {
      c.textContent = ''; c.className = 'gzc ' + (o ? o.cls : '');
      var t = o ? o.head : S.busy ? 'Checking\u2026' : online() ? 'Check again to see' : 'No signal', say = o ? o.say : [], b, mark;
      if (S.ask) {
        var others = h.list.filter(function (n) { return n !== GRIZ && n !== CORB; });
        t = 'Link Grizzly and Corbett?';
        say = say.slice(); if (others.length) say.push('It also joins what is on your hub now: ' + join(others.map(name)) + '.');
      }
      add(c, 'h3', '', t).tabIndex = -1;
      say.forEach(function (x) { add(c, 'p', '', x); }); E.ends = l && !S.ask ? add(c, 'p') : null;
      if (h.note && h.note.where === 'pair') add(c, 'p', 'w', NOTE[h.note.k]);
      if (!o && !S.busy) add(c, 'p', '', online() ? 'The last check is too old to trust.' : 'This needs the internet.');
      if (S.ask) {
        mark = hours(c, h.keeps ? 'Keep them linked:' : 'The link ends by itself after:', function () { return b; });
        b = btn(c, 'go gzbig', '', function () { S.ask = false; if (!H.link(need(H.view()), S.hours, false, 'pair')) paint(); }, 'go'); mark();
        btn(c, '', 'Cancel', function () { S.ask = false; paint(); }, 'no');
      } else if (o && o.btn === 'link') btn(c, 'go gzbig', 'Link', function () { S.ask = true; S.hours = usual(H.view()); paint(); focus(E.card.querySelector('h3')); }, 'link');
      else if (o && o.btn === 'unlink') { if (o.listen && page('asl')) btn(c, 'gzbig', 'Listen here', function () { page('listen', CORB); }, 'listen'); btn(c, 'gzbig gzred', 'Unlink', function () { H.unlink([GRIZ, CORB], 'pair'); }, 'unlink'); }
      else if (o && o.btn === 'stop') btn(c, 'gzred', 'Stop', function () { var x = h.busy && h.job ? h.job : h.pend; H.unlink(x ? x.nodes : [GRIZ, CORB], 'pair'); }, 'stop');      // only what this tap asked for: a node that was there before stays
      else if (o && (o.btn === 'force' || o.btn === 'leave')) force(c, h, 'pair');
      if (o && o.v) add(c, 'p', 'm', 'Checked ' + clock(S.at) + '. AllStar\u2019s status can be a minute or two behind.');
      put(E.sr, t + (say.length ? (/\u2026$/.test(t) ? ' ' : '. ') + say.join(' ') : '') + (l && !S.ask ? ' ' + l.at : '') + (h.note && h.note.where === 'pair' ? ' ' + NOTE[h.note.k] : ''));
    });
  }
  function force(c, h, where) {      // the second, plain question. The nodes and hours are the ones he asked for
    var j = h.job, off = j.code === 'tuned';      // a yes he gave before stays a yes: the hub may come back with the other question
    add(c, 'p', '', off ? 'Leave it and link?' : 'Link anyway?');
    btn(c, 'gzred', off ? 'Leave it and link' : 'Link anyway', function () { H.link(j.nodes, j.hours, j.force || !off, where, j.leave || off); }, 'force'); btn(c, '', 'Don\u2019t link', H.forget, 'no');
  }
  function paintPhone(w, h, ready) {
    var key = w && w.code ? w.code + w.label : '', gone = !ready && h.net !== 'wait' && h.net !== 'old';
    if (gone !== S.gone) { S.gone = gone; E.how.open = gone; }      // by itself only when the hub can't do it
    E.how.hidden = !key;
    if (key === S.how) return;
    S.how = key; E.steps.textContent = ''; if (!key) return;
    if (PHONE) { var p = add(E.steps, 'a', 'gzw', (w.act === 'link' ? 'Link' : 'Unlink') + ' with Holden Phone'); p.href = PHONE + '#allstar=grizzly-' + w.act; p.target = '_blank'; p.rel = 'noopener'; }
    var a = add(E.steps, 'a', 'gzw', 'Call AllStar\u2019s phone line'), u = add(E.steps, 'ol', 'gzs'); a.href = 'tel:' + LINE;
    step(u, 'Call ' + LINE_TEXT + ' and choose option 1.');
    step(u, 'Enter Grizzly\u2019s node:', String(GRIZ));
    step(u, 'Enter your AllStar PIN on the call. This app never asks for it.');
    step(u, w.act === 'link' ? 'Listen first. If it\u2019s quiet, give your callsign: *99 to talk, # to stop.' : 'Listen first, and wait for a break.');
    step(u, w.label + ':', w.code);
    step(u, 'Wait to hear it say ' + (w.act === 'link' ? 'connected' : 'disconnected') + ', then hang up.' + (w.act === 'link' ? ' Hanging up doesn\u2019t unlink them.' : ''));
  }

  /* ---- "Your link hub" ---- */
  var LAST = { loop: 'Audio loop, so your hub dropped ', doubt: 'Possible loop, so your hub dropped ', keyed: 'Both sides were on the air at once, so your hub dropped ', quiet: 'Unlinked after 30 quiet minutes', time: 'Time ran out, so your hub dropped ', off: 'Your hub was switched off and dropped ', restart: 'Your hub restarted and dropped ', gone: 'Couldn\u2019t keep it linked, so your hub gave up on ', net: 'A net started, so your hub paused ' };
  root.HoldenGriz.say.LAST = LAST;      // patchboard
  function paintHub(h, ready) {
    var c = E.hub, ok = h.net === 'ok', p = h.pend, j = h.job && h.job.where === 'hub' ? h.job : null, n = h.list.length, up = h.list.filter(function (x) { return h.links[x].up; }).length, t, say = [], cls = '', warn = '', l = n ? until(h) : null, bk = backs(h, h.list);
    if (!ok) { t = AWAY[h.net]; cls = h.net === 'wait' || h.net === 'old' ? '' : 'warn'; say = t[1] ? [h.net === 'lost' && h.keeps ? 'Your hub isn\u2019t answering. What it links stays linked until its time is up, or until you unlink.' : t[1]] : []; t = t[0]; if (n) say.push('Last seen on it at ' + clock(h.at) + ': ' + join(h.list.map(name)) + '.'); }
    else if (!h.ready) { t = DOWN[h.why] || DOWN['']; cls = 'warn'; say = [t[1]]; t = t[0]; }
    else { t = !n ? 'Ready. Nothing linked.' : up < n ? up + ' of ' + n + ' linked' + (bk.length ? '' : ' so far') : n + (n === 1 ? ' node linked' : ' nodes linked'); if (n === 1 && up) say.push('One node alone is joined to nothing. Add another.'); else if (n && !bk.length && !pairOn(h)) say.push(h.own ? 'The app stays free: change channel or close it, the link stays on.' : 'Leaving AllStar or closing the app keeps the link.'); }
    if (ok && h.ready && n) { var wn = netWords(h, bk.length === 1 && h.onair && h.onair.from <= h.now ? name(bk[0]) : ''); if (wn) say.push(wn); }
    if (p && p.kind === 'link' && p.where === 'hub') { t = p.lost ? 'Not sure it linked' : 'Asking your hub\u2026'; say = p.lost ? ['The app lost contact right after your tap. It is asking again.'] : p.slow ? ['Your hub is slow to answer. Still waiting.'] : []; }
    else if (ok && h.busy && j) { t = j.state === 'checking' ? 'Checking for a loop\u2026' : 'Linking\u2026'; say = [(j.by ? j.by + ' is linking ' : '') + join(j.nodes.map(name)) + (j.state === 'linking' ? '. Usually under 20 seconds.' : '.')]; }
    else if (p && p.kind === 'unlink') { t = p.lost ? 'Not sure it unlinked' : 'Unlinking\u2026'; if (p.lost) say = ['The app lost contact with your hub. It is asking again.']; }
    var lost = ok && h.last && (LAST[h.last.code] || h.last.by) && h.now - h.last.at < 43200000 && !h.busy && h.last.at > h.newest ? (LAST[h.last.code] || h.last.by + ' unlinked ') + (h.last.code === 'quiet' ? '' : join(h.last.nodes.map(name)) || 'its links') + ' at ' + clock(h.last.at) + '.' : '';
    if (h.note && h.note.where === 'hub') warn = NOTE[h.note.k];
    else if (ok && j && j.state === 'refused') { warn = join(j.nodes.map(name)) + ': ' + (j.code === 'unknown' ? 'can\u2019t tell if this would make a loop.' : j.code === 'net' ? 'a net is on.' : j.code === 'tuned' ? 'your app is on ' + j.who + '.' : REFUSE[j.code] || 'Your hub said no. Nothing was linked.') + (lost && h.last.at >= j.at - 2000 ? ' ' + lost : ''); }      // a loop seen while a third node was added: the hub drops the old links too, so both are said
    else warn = lost;
    var key = JSON.stringify([t, say, cls, warn, ok, h.busy, h.links, h.list.map(name), !!l, h.open, h.keeps, bk.map(function (x) { return next(h, [x]); }), p && [p.kind, p.nodes, p.all, p.lost], j, S.more, h.net]);
    if (key !== S.hkey) {
      S.hkey = key;
      keep(c, function () {
        c.textContent = ''; c.className = 'gzc ' + cls; add(c, 'h3', '', t).tabIndex = -1;
        say.forEach(function (x) { add(c, 'p', '', x); }); if (warn) add(c, 'p', 'w', warn);
        if (ok && j && j.state === 'refused' && (j.code === 'unknown' || j.code === 'tuned' || j.code === 'net') && j.mine) { add(c, 'p', '', REFUSE[j.code]); force(c, h, 'hub'); }
        if (ok && h.busy && j) btn(c, 'gzred', 'Stop', function () { H.unlink(j.nodes, 'hub'); }, 'stop');
        var off = !!(p && p.kind === 'unlink' && !p.lost), u = n && ok ? add(c, 'ul', 'gzl') : null;
        if (u) h.list.forEach(function (x) {
          var li = add(u, 'li'), d = add(li, 'div', '', name(x)), k = h.links[x], b = add(li, 'button', 'b', 'Remove');
          add(d, 'small', '', (NAME[x] ? 'Node ' + x + ' \u00B7 ' : '') + (k.up ? 'linked ' + clock(k.since) + (k.by ? ' by ' + k.by : '') : k.back ? h.onair && h.onair.from <= h.now && next(h, [x]) ? 'paused for the ' + h.onair.name + ', back at about ' + next(h, [x]) : next(h, [x]) ? 'dropped off, next try ' + next(h, [x]) : 'dropped off, linking again\u2026' : 'connecting\u2026'));
          b.setAttribute('aria-label', 'Remove ' + name(x)); b.dataset.k = 'r' + x; b.disabled = off; b.onclick = function () { H.unlink([x], 'hub'); };
        });
        E.left = l ? add(c, 'p') : null;
        if (l && ok) {
          if (S.more) { var f = add(c, 'fieldset', 'gzhr'), d2; add(f, 'legend', '', h.keeps ? 'From now, keep it linked:' : 'From now, keep it linked for:'); d2 = add(f, 'div');
            choices(h).forEach(function (x) { var b = add(d2, 'button', 'b', hrs(x)); b.dataset.k = 'x' + x; if (!x) b.dataset.u = '1'; b.disabled = !!p; b.onclick = function () { if (Date.now() - S.moreAt < 350) return; S.more = false; H.extend(x); }; }); }      // a tap in the first 0.35 s was the second half of a double tap
          else btn(c, '', h.open ? 'Change the time' : 'Extend or change the time', function () { S.more = true; S.moreAt = Date.now(); paint(); focus(E.hub.querySelector('[data-k="x1"]')); }, 'more').disabled = !!p;
        }
        if (u) btn(c, 'gzred', 'Unlink all', function () { H.unlink(null, 'hub'); }, 'all').disabled = off;
        if (h.net === 'lost') btn(c, '', 'Try your hub again', function () { H.look(); }, 'try');
        put(E.sr2, 'Your link hub: ' + t + ' ' + say.join(' ') + (warn ? ' ' + warn : ''));
      });
    }
    if (E.left && l) { put(E.left, l.t); E.left.className = l.low ? 'w' : ''; }
    if (ok && known(h).some(function (x) { return !NAME[x]; })) learn();
  }
  function rowName(r) { return root.HoldenFind ? root.HoldenFind.fromAsl(r).name : [r.city, r.call].filter(Boolean).join(' '); }
  var LIST = 'asldir.txt?v=20261223';
  function known(h) { return h.job && h.job.app ? h.list.concat(h.job.app) : h.list; }
  function learn() {      // names for nodes that are on the hub already, or that the app is on: our own copy of the public list, nothing is asked outside
    if (S.names || !root.HoldenASL) return; S.names = true; var my = S;
    root.HoldenASL.load(LIST).then(function (all) { if (S !== my) return; known(H.view()).forEach(function (n) { if (!NAME[n]) all.forEach(function (r) { var x = rowName(r), c = String(r.city || '').split(',')[0]; if (r.node === n) NAME[n] = x.indexOf(c) < 0 ? x + ' ' + c : x; }); }); paint(); }, function () { /* numbers do */ });
  }

  /* ---- add a node. It keeps its own elements, so a new status never takes the words he is typing ---- */
  function paintAdd(h, ready) {
    var can = ready && !h.busy && !h.pend && h.list.length < MOST;
    E.addb.hidden = !can || S.add; E.add.hidden = !can || !S.add;
    if (can && S.pick && h.links[S.pick.node]) { S.pick = null; S.add = false; E.q.value = ''; E.addb.hidden = false; E.add.hidden = true; }
    var key = JSON.stringify([S.pick, h.list, S.add, S.pick && longer(h)]); if (key === S.akey) return; S.akey = key;
    keep(E.pick, function () {
      var x = S.pick, b, mark; E.pick.textContent = ''; E.find.hidden = !!x; if (!x) return;
      add(E.pick, 'h3', '', x.name).tabIndex = -1; add(E.pick, 'p', 'm', [x.name.indexOf(x.place) < 0 && x.place, 'Node ' + x.node].filter(Boolean).join(' \u00B7 ')); add(E.pick, 'p', '', x.say);
      if (h.list.length) add(E.pick, 'p', '', 'It would be joined to ' + join(h.list.map(name)) + ' and everything linked there. Listen first.');
      mark = hours(E.pick, h.keeps ? h.list.length ? 'Keep your whole hub linked:' : 'Keep it linked:' : h.list.length ? 'Your whole hub then ends after:' : 'The link ends by itself after:', function () { return b; });
      b = btn(E.pick, 'go gzbig', '', function () { NAME[x.node] = NAME[x.node] || x.name; if (H.link([x.node], S.hours, false, 'hub')) { S.pick = null; S.add = false; E.q.value = ''; search(); paint(); focus(E.hub.querySelector('h3')); } }, 'go'); mark();
      btn(E.pick, '', 'Pick another', function () { S.pick = null; paint(); focus(E.q); }, 'no');
    });
  }
  function pick(r) {
    var A = root.HoldenASL, my = S, x = S.pick = { node: r.node, name: NAME[r.node] || (r.call ? rowName(r) : 'Node ' + r.node), place: r.city || '', say: 'Checking what is linked behind it\u2026' };
    S.hours = usual(H.view()); paint(); focus(E.pick.querySelector('h3'));
    A.reach(x.node, function () { return S !== my || my.pick !== x; }).then(function (l) { return A.sentence(l).replace(/^Talking also goes out on: /, 'Linked behind it: '); }, function (e) { return e && e.message === 'budget' ? WHY.busy.split('.')[0] + '. What is behind this one can\u2019t be shown yet.' : 'Couldn\u2019t check what is linked behind it.'; })
      .then(function (t) { if (S === my && S.pick === x) { x.say = t; paint(); } });
  }
  function row(r) {
    var b = add(null, 'button', 'gzgo'), on = !!H.view().links[r.node]; add(b, 'b', '', NAME[r.node] || (r.call ? rowName(r) : 'Node ' + r.node)); add(b, 'span', '', (r.city && b.textContent.indexOf(r.city) < 0 ? r.city + ' \u00B7 ' : '') + 'Node ' + r.node + (r.call ? '' : ' \u00B7 not in the list') + (on ? ' \u00B7 on your hub now' : ''));
    b.disabled = on; b.onclick = function () { pick(r); }; return b;
  }
  function search() {
    var A = root.HoldenASL, q = E.q.value.trim(), my = S, id = ++S.typed, host = E.res; host.textContent = '';
    if (!q) return;
    if (/^\d+$/.test(q)) {
      if (q.length < 4) return;
      if (!canLink(+q)) { add(host, 'p', 'gzn', 'That number can\u2019t be linked. AllStar nodes here are 2000 to 2999999, and our own don\u2019t count.'); return; }
      A.load(LIST).then(function (all) { return all.filter(function (r) { return r.node === +q; })[0]; }, function () { return null; }).then(function (r) { if (S === my && S.typed === id) host.appendChild(row(r || { node: +q })); });
    } else if (A.wants(q)) A.searchInto(host, q, { url: LIST, cls: 'gzn', end: 'A listing is not a sign the node is on the air.', row: function (r) { return canLink(r.node) ? row(r) : doc.createTextNode(''); } });
    else add(host, 'p', 'gzn', 'Type a little more.');
  }

  function tick(e) { if (!S || doc.hidden) return; var back = e && e.type !== undefined, busy = S.v && (S.v.why === 'busy' || S.v.why === 'silent'); if (back) H.wake(); if (Date.now() - S.tried > (back || busy ? AGAIN : EVERY)) run(); else paint(); }      // back from the call: look again
  function build() {
    var t, s; style();
    box = add(null, 'div'); box.id = 'griz'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'gzh');
    t = add(add(box, 'div', 'fdtop'), 'div', 'fdhd'); t.style.marginBottom = '0';
    s = add(t, 'button', 'gzback', '\u2039'); s.setAttribute('aria-label', 'Back'); s.onclick = function () { page('shield'); back(); };      // in the PC app a talk bolt can be right behind it: the second half of a double click must not press it
    E.h = add(t, 'h2', '', 'Link repeaters'); E.h.id = 'gzh'; E.h.tabIndex = -1;
    E.sr = add(box, 'div', 'sr'); E.sr.setAttribute('role', 'status'); E.sr2 = add(box, 'div', 'sr'); E.sr2.setAttribute('role', 'status');
    s = add(box, 'div', 'gzb');
    add(s, 'div', 'gzt', 'Grizzly and Corbett');
    E.card = add(s, 'div', 'gzc'); E.again = btn(s, '', 'Check again', function () { H.look(); run(); });
    E.how = add(s, 'details', 'gzd'); add(E.how, 'summary', '', 'Or by phone'); E.steps = add(E.how, 'div');
    add(s, 'div', 'gzt', 'Your link hub');
    E.hub = add(s, 'div', 'gzc');
    E.addb = btn(s, '', 'Add a node', function () { S.add = true; paint(); focus(E.q); });
    E.add = add(s, 'div', 'gzc gzadd'); E.find = add(E.add, 'div', 'gzadd'); E.find.style.cssText = 'margin:0;padding:0;border:0';
    t = add(E.find, 'label', '', 'Node number, callsign, city or frequency'); t.htmlFor = 'gzq';
    E.q = add(E.find, 'input'); E.q.id = 'gzq'; E.q.type = 'text'; E.q.maxLength = 40; E.q.autocomplete = 'off'; E.q.spellcheck = false; E.q.setAttribute('autocapitalize', 'off'); E.q.setAttribute('enterkeyhint', 'search');
    E.q.oninput = search; E.q.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); E.q.blur(); } };
    E.res = add(E.find, 'div'); btn(E.find, '', 'Close', function () { S.add = false; E.q.value = ''; search(); paint(); focus(E.addb); }); E.pick = add(E.add, 'div');
    add(s, 'p', 'm', 'Grizzly 147.040 / 440.550 (K7RPT). Corbett 145.410 (N7LF). Opening this screen links nothing and calls nobody.');
    doc.body.appendChild(box);
    H = Hub(real(function (f) { return token ? token(f) : null; }, paint));
    root.addEventListener('offline', tick); root.addEventListener('online', tick); doc.addEventListener('visibilitychange', tick);
  }
  function real(tok, change) {
    return { fetch: function (u, o) { return root.fetch(u, o); }, token: tok, now: function () { return Date.now(); }, set: function (f, ms) { return root.setTimeout(f, ms); }, clear: function (t) { root.clearTimeout(t); },
      online: online, visible: function () { return !doc.hidden; }, change: change, rid: rid, node: hubNode, tuned: function () { return page('tuned') || 0; }, name: plain, left: function (on) { page('left', on); } };
  }
  /* which node the hub is on, as /status said last (this page, or the one before it). hubNode(n) keeps it */
  var at = 0;
  function hubNode(n) { if (n) { if (n !== at) page('hubnode', n); at = n; } else if (!at) { n = Number(page('hubnode')); return ourNode(n) ? n : APP; } return at; }
  function own() { return hubNode() !== APP; }
  var styled = false; function style() { if (!styled) add(doc.head, 'style', '', CSS); styled = true; }

  /* ---- the question before AllStar is tuned, over whatever is on the screen ---- */
  var gate = null, qbox = null, qwas = null, qkey = '';
  var SAID = { back: function (q) { return 'Link kept. The app is back on ' + plain(q.was) + '.'; }, none: function () { return 'Link kept. The app is on no AllStar node now.'; }, refused: refused,
    kept: function () { return 'Link kept. The app stayed where it was.'; }, left: function () { return 'The app stayed where it was. To see if they are still linked: ' + where() + '.'; }, cant: function () { return 'The app can\u2019t switch right now, so nothing was unlinked. Try again in a moment.'; },
    auto: function (q) { return 'Your node is linking ' + join(q.on.map(plain)) + ', so the app didn\u2019t go back to ' + plain(q.node) + '.'; } };
  function ask(s) {
    var key = s ? JSON.stringify(s) : '', c, t; if (key === qkey) return; qkey = key;
    if (!s) { if (qbox) { page('shield'); qbox.remove(); qbox = null; if (qwas && qwas.isConnected) focus(qwas); qwas = null; } return; }
    if (!qbox) {
      style(); qwas = doc.activeElement; if (qwas && qwas.blur) qwas.blur();
      qbox = add(doc.body, 'div'); qbox.id = 'gzask'; c = add(qbox, 'div', 'gzc warn'); c.setAttribute('role', 'alertdialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-labelledby', 'gzat'); c.setAttribute('aria-describedby', 'gzap');
    }
    c = qbox.firstChild; c.textContent = ''; qbox.at = Date.now();
    t = add(c, 'h3', '', s.at === 'drop' ? 'Unlinking\u2026' : 'Your node is linking ' + join(s.on.map(plain)) + '.'); t.id = 'gzat'; t.tabIndex = -1;
    if (s.bad) add(c, 'p', 'w', 'Unlinking didn\u2019t go through. Still linked.');
    add(c, 'p', '', s.at === 'drop' ? s.lost ? 'Your hub is slow to answer. Still waiting. The app switches only when they are unlinked.' : 'Then the app switches to ' + plain(s.node) + '.' : 'Switching to ' + plain(s.node) + ' unlinks ' + (s.on.length > 1 ? 'them.' : 'it.')).id = 'gzap';
    if (s.at === 'ask') { btn(c, 'gzred', 'Unlink and switch', function () { if (Date.now() - qbox.at > 350) gate.yes(); }, 'yes'); btn(c, 'go', 'Keep the link', gate.no, 'keep'); }      // a tap in the first 0.35 s was meant for what was here before
    else if (s.lost) btn(c, '', 'Stop waiting', gate.no, 'keep');
    focus(t);      // the heading, not a button: a held Enter key must not unlink
  }
  function refused(q) { return 'Your node is linking ' + join(q.on.map(plain)) + ', so it can\u2019t go to ' + plain(q.node) + '.'; }
  var held = null;
  function holds() { if (!held) { var e = real(function (f) { return page('token', f); }, null); e.held = function () { page('held'); }; held = Held(e); } return held; }
  /* the line over the talk button. there = AllStar's page shows the link node in there. On a node of its own the hub is asked only then; else what the card
     saw in the last 5 minutes counts, because that page runs behind */
  root.HoldenGriz.held = function (node, there) {
    if (!allowed(page('call')) || (!own() && !first(page('call')))) return Promise.resolve(null);
    return (own() && !there ? Promise.resolve(holds().known(node, LAG)) : holds().ask(node)).then(function (x) { return x && { names: join(x.nodes.map(plain)), many: x.nodes.length > 1, sure: x.sure, own: own() }; });
  };
  root.HoldenGriz.why = function (node) { var l = held && !own() && first(page('call')) ? held.list() : []; return l.length && !has(l, node) ? refused({ on: l, node: node }) + ' To hear them: ' + where() + '.' : ''; };
  root.HoldenGriz.holding = function () { return !!(held && !own() && first(page('call')) && held.list().length); };      // as far as this page knows, his node links something
  root.HoldenGriz.may = function (call) { return allowed(call) && (first(call) || own()); };      // does this one get the button now
  root.HoldenGriz.linked = function () {      // for a light: two or more linked, as far as this page knows. A hub on its own node is asked again (once a minute at most) while it says so
    if (!held || !root.HoldenGriz.may(page('call'))) return false;
    if (own() && held.list().length && !doc.hidden) held.ask(0);
    return held.list().length > 1;
  };
  /* index.html calls this before every tune of AllStar. true = wait, go() comes later or never */
  root.HoldenGriz.before = function (node, go, auto) {
    if (own() || !first(page('call'))) return false;
    if (!gate) { var e = real(function (f) { return page('token', f); }, null); e.show = ask; e.can = function () { return !!page('can'); }; e.hold = function (x) { page('hold', x); }; e.retune = function (n) { page('retune', n); }; e.saw = function (v) { holds().saw(v); }; e.note = function (k, q) { page('note', SAID[k](q)); }; gate = Gate(e); }
    return gate.ask(node, go, auto);
  };

  /* the one-click button of the PC app (dmr/desktop/quicklink.js): the card's own hub client, sign-in and check, for a second place on the page */
  root.HoldenGriz.seat = function (change, pace, busy) {      // busy() = a click is being worked on: then the hub is asked in a hidden window too
    var e = real(function (f) { return page('token', f); }, change); e.pace = pace; e.visible = function () { return !doc.hidden || busy(); };
    return { hub: Hub(e), pair: [GRIZ, CORB], need: need, name: plain,
      check: function (on) { var t = Date.now(); return readPage(hubNode(), on).then(function (v) { v.at = t; return v; }); },
      saw: function (v) { if (v.own && v.net === 'ok') holds().saw(v); },      // so the light and the words over the talk button know it too
      out: function () { if (first(page('call'))) return false; hubNode(APP); return true; },      // "not for you": KK7ION's button goes, as in the card
      card: function () { return !!S; }, cardLook: function () { if (S) H.look(); } };
  };

  function rid() { var a = new Uint8Array(12), s = 'app-'; root.crypto.getRandomValues(a); a.forEach(function (x) { s += ('0' + x.toString(16)).slice(-2); }); return s; }
  function open() { LIST = page('list') || LIST; S = { v: null, at: 0, tried: 0, busy: false, key: null, hkey: null, akey: null, how: null, gone: null, ask: false, hours: 0, more: false, moreAt: 0, add: false, pick: null, typed: 0, names: false }; E.q.value = ''; E.res.textContent = ''; box.hidden = false; focus(E.h); clearInterval(timer); timer = setInterval(tick, 5000); H.open(); run(); }
  function close() { if (!S) return; S = null; H.close(); clearInterval(timer); box.hidden = true; [E.card, E.steps, E.hub, E.pick, E.res, E.sr, E.sr2].forEach(function (e) { e.textContent = ''; }); E.left = E.ends = null; }
  function back() { close(); var g = doc.querySelector('[data-fk="griz"]'); if (g) focus(g); }
  doc.addEventListener('keydown', function (e) {      // the question first of all: no key reaches the page behind it (the space bar talks there)
    if (!qbox) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (!e.repeat) gate.no(); return; }
    var f = qbox.querySelectorAll('button'), c = doc.activeElement;
    if (e.key === 'Tab') { e.preventDefault(); if (f.length) f[c === f[0] || (e.shiftKey && c !== f[f.length - 1]) ? f.length - 1 : 0].focus(); }
    else if (!qbox.contains(c) || (e.repeat && c.tagName === 'BUTTON')) e.preventDefault();
  }, true);
  doc.addEventListener('keydown', function (e) {      // our keys first: Find is still open underneath
    if (!S || (e.key !== 'Escape' && e.key !== 'Tab')) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); back(); return; }
    var f = Array.prototype.filter.call(box.querySelectorAll('button,a[href],input,summary'), function (x) { return x.offsetParent !== null && !x.disabled; }), a = f[0], z = f[f.length - 1], c = doc.activeElement;
    if (!box.contains(c)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey ? c === a || c === E.h : c === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  }, true);
  root.HoldenGriz.button = function (host, call, tok) {
    if (!allowed(call)) return;
    if (!first(call) && !own()) {      // the older hub is not for him, and nobody knows yet which one is there: ask it, and show the button when it lets him in
      var spot = add(host, 'div'); spot.hidden = true;
      (function look1() { holds().ask(0, true).then(function () { if (!spot.isConnected || !spot.hidden) return; if (own()) { spot.hidden = false; root.HoldenGriz.button(spot, call, tok); } else root.setTimeout(look1, 60000); }); })(); return;
    }
    if (!box) build();
    token = typeof tok === 'function' ? tok : null;
    var b = add(host, 'button', 'gzgo'); b.dataset.fk = 'griz'; add(b, 'b', '', 'Link repeaters'); add(b, 'span', '', 'Grizzly and Corbett, and your own link hub'); b.onclick = open;
  };
  root.HoldenGriz.close = close;
})(typeof window !== 'undefined' ? window : globalThis);
