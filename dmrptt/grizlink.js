/* grizlink.js (12-25, offline build, NOT live): "Link repeaters" inside Find, KJ7DTS only.
   Top:    are Grizzly and Corbett linked right now, directly, through the hubs or by his own node, and one tap to link them.
   Below:  his own link hub (node 697846, a junction with no radio), through asl-hub on his server: what is on it, add, remove, time left.
   By phone: the codes for AllStar's phone line, folded away. "Call" is a plain phone link that he taps; it holds the public
           number only (an iPhone refuses * and # in a phone link). It never asks for, keeps or sends the AllStar PIN.
   Opening the screen links nothing. A tap sends one request, never repeated by itself; after a lost answer it asks /status again.
   Asked:  AllStarLink's public stats API, node numbers only, through asldir.js and its shared 12-a-minute counter; and asl-hub,
           only while this screen is open, with the sign-in token in the Authorization header.
   Rule:   a link button or link code shows only on PROOF that they are not joined: one side's whole network was read, every node
           in it reported, and the other repeater is not in it. Anything less is "can't tell", because a second path between them
           is an audio loop. The hub checks again itself before it links.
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
      var o = { ok: !!r.ok, two: [], ears: [], mine: !!r.mine, hub: !!r.hub, name: {}, sink: false };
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
  /* ==== the link hub: his own node 697846, through asl-hub on his server. Sends only while the screen is open, one request for one tap.
     After a lost answer it asks /status again and says what that says: it never assumes and never sends a tap twice. ==== */
  var HUBAPI = 'https://kj7dts-server.tail34c6a5.ts.net/aslhub', FAST = 3000, SLOW = 20000, LATE = 10000, LAG = 300000, MOST = 4;      // LAG = how long AllStar's public page may still show the old links
  function whole(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n > 0; }
  function canLink(n) { return whole(n) && n >= 2000 && n <= 2999999 && n !== 69784 && !(n >= 697840 && n <= 697849); }
  /* an answer this app does not fully understand is no answer */
  function clean(d) {
    if (!d || d.v !== 1 || !whole(Math.floor(d.now)) || typeof d.ready !== 'boolean' || !Array.isArray(d.links)) return null;
    function nums(a) { return Array.isArray(a) ? a.filter(whole) : []; }
    function word(x) { return /^[a-z]{1,20}$/.test(x) ? x : ''; }
    if (!d.links.every(function (l) { return l && whole(l.node) && (l.state === 'up' || l.state === 'connecting'); })) return null;
    var j = d.job, l = d.last;
    return { now: d.now, ready: d.ready, why: word(d.why), ends: d.ends > 0 ? +d.ends : 0,
      links: d.links.map(function (x) { return { node: x.node, up: x.state === 'up', since: +x.since || 0 }; }),
      job: j && has(['checking', 'linking', 'done', 'refused'], j.state) ? { rid: String(j.rid), state: j.state, code: word(j.code), nodes: nums(j.nodes), at: +j.at || 0 } : null,
      last: l && word(l.code) ? { code: l.code, nodes: nums(l.nodes), at: +l.at || 0 } : null };
  }
  /* env: {fetch, token(again), now, set, clear, online, visible, change, rid} so the tests can run it with a fake server and a fake clock */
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
    function plan(ms) { env.clear(timer); if (live) timer = env.set(poll, ms === undefined ? active() || h.pend ? FAST : SLOW : ms); }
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
      h.net = 'ok'; h.st = st; h.at = env.now(); h.skew = st.now * 1000 - h.at;
      if (st.links.length || active()) touched = h.at;
      if (j && spare && j.rid === spare.rid) spare = null;
      if (!p || p.wait) return;
      if (p.kind === 'link') {
        h.pend = null;      // from here on the hub's own job is what counts
        if (!(j && j.rid === p.rid)) { if (!p.nodes.every(on)) { spare = { key: p.key, rid: p.rid, at: h.at }; h.note = { k: 'notgot', where: p.where }; } }
      } else if (p.kind === 'unlink') {
        if (!(p.all ? st.links.length : p.nodes.some(on)) && !(active() && (p.all || p.nodes.some(function (n) { return has(j.nodes, n); })))) h.pend = null;
        else if (p.lost || h.at - p.at > 12000) { h.pend = null; h.note = { k: 'unlinkfail', where: p.where }; }
      } else { h.pend = null; if (p.lost && Math.abs(st.ends - st.now - p.hours * 3600) > 120) h.note = { k: 'extfail', where: p.where }; }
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
      link: function (nodes, hours, force, where) {
        nodes = nodes.filter(canLink); if (!nodes.length || nodes.length > MOST) return false;
        var key = JSON.stringify([nodes, hours, !!force]), rid = spare && spare.key === key && env.now() - spare.at < 120000 ? spare.rid : env.rid();      // the hub may still get the lost one: the same id can't link twice
        if (h.st && h.st.job) gone[h.st.job.rid] = 1;
        delete gone[rid];
        if (!act({ kind: 'link', nodes: nodes, hours: hours, rid: rid, key: key, where: where }, '/link', { rid: rid, nodes: nodes, hours: hours, force: !!force })) return false;
        mine = { rid: rid, nodes: nodes, hours: hours, where: where }; return true;
      },
      unlink: function (nodes, where) { if (h.st && h.st.job) gone[h.st.job.rid] = 1; if (mine) gone[mine.rid] = 1; return act({ kind: 'unlink', nodes: nodes || [], all: !nodes, where: where }, '/unlink', nodes ? { nodes: nodes } : { all: true }); },
      extend: function (hours) { return act({ kind: 'extend', nodes: [], hours: hours, where: 'hub' }, '/extend', { hours: hours }); },
      forget: function () { if (h.st && h.st.job) gone[h.st.job.rid] = 1; env.change(); },
      view: function () {
        var s = h.st, j = s && s.job, now = env.now(), v = { net: h.net, at: h.at, now: now, touched: touched, ready: !!s && s.ready, why: s ? s.why : '', links: {}, list: s ? s.links.map(function (l) { return l.node; }) : [],
          newest: s ? s.links.reduce(function (a, l) { return Math.max(a, l.since * 1000 - h.skew); }, 0) : 0, ends: s && s.ends ? s.ends * 1000 - h.skew : 0, last: s && s.last ? { code: s.last.code, nodes: s.last.nodes, at: s.last.at * 1000 - h.skew } : null, job: null, busy: active(), note: h.note, pend: null };
        if (s) s.links.forEach(function (l) { v.links[l.node] = { up: l.up, since: l.since * 1000 - h.skew }; });
        if (h.pend) v.pend = { kind: h.pend.kind, nodes: h.pend.nodes, all: !!h.pend.all, where: h.pend.where, lost: h.pend.lost, slow: now - h.pend.at > 5000 };
        if (j && (active() || (j.state === 'refused' && !gone[j.rid] && ((mine && mine.rid === j.rid) || s.now - j.at < 120)))) {
          var my = mine && mine.rid === j.rid ? mine : null;
          v.job = { state: j.state, code: j.code, nodes: j.nodes, at: j.at * 1000 - h.skew, mine: !!my, hours: my ? my.hours : 0, where: my ? my.where : has(j.nodes, GRIZ) && has(j.nodes, CORB) ? 'pair' : 'hub' };
        }
        return v;
      }
    };
  }

  /* ---- words for the hub ---- */
  var REFUSE = {
    joined: 'They are already joined another way. Linking again would make an audio loop, so nothing was linked.',
    unknown: 'Not every node could be read, so there may already be another way between them. Two ways make an echo that can lock up repeaters.',
    badnode: 'That node number can\u2019t be linked.', blocked: 'That node is on your do-not-link list.',
    full: 'Your hub holds ' + MOST + ' nodes at most. Remove one first.', cap: 'That is a lot of links in 10 minutes. Wait a few minutes, then try again.',
    off: 'Your hub is switched off. Nothing was linked.', asterisk: 'Your node isn\u2019t running. Nothing was linked.', unregistered: 'AllStar doesn\u2019t see your node right now. Nothing was linked.',
    noanswer: 'A node didn\u2019t accept the link within 30 seconds. Nothing from this try was left linked.'
  };
  var NOTE = {
    token: 'Your sign-in had run out, so your hub did nothing. It is fresh again: tap once more.', busy: 'Your hub is already working on another link. Wait for it to finish.',
    bad: 'Your hub didn\u2019t accept that. Nothing was changed.', nosend: 'That tap didn\u2019t go out. Nothing was changed.', notgot: 'Your hub didn\u2019t get that tap. Nothing new was linked.',
    unlinkfail: 'Unlinking didn\u2019t go through. Still linked. Try again.', extfail: 'The time wasn\u2019t changed. Try again.'
  };
  var DOWN = { off: ['Switched off', 'It is turned off on your server, so it links nothing.'], asterisk: ['Not running', 'Your node isn\u2019t running on your server.'],
    unregistered: ['AllStar doesn\u2019t see it', 'Your node isn\u2019t signed in to AllStar right now.'], starting: ['Starting up', 'Give it a minute.'], '': ['Not ready', 'It can\u2019t link anything right now.'] };
  var AWAY = { wait: ['Asking your hub\u2026', ''], lost: ['Can\u2019t reach it', 'Your hub isn\u2019t answering. Any links it has end by themselves when their time is up.'],
    nosignal: ['No signal', 'This needs the internet.'], signin: ['Sign in again', 'Your sign-in has run out. Sign out of the app and in again.'], denied: ['Not allowed', 'This sign-in can\u2019t use the hub.'] };
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function left(ends, now) {
    var m = Math.ceil((ends - now) / 60000), h = Math.floor(m / 60);
    if (m <= 0) return { t: 'Time is up. Your hub is dropping its links.', low: true };
    return { t: 'Ends at ' + clock(ends) + ' (' + (h ? h + ' h ' : '') + (h && !(m % 60) ? '' : m % 60 + ' min ') + 'left).', low: m <= 15 };
  }
  function pairOn(H) { return !!(H.links[GRIZ] && H.links[CORB]); }
  function need(H) { return [GRIZ, CORB].filter(function (n) { return !H.links[n]; }); }

  /* The top card: v = what AllStar's public page proves (check), H = the hub's own answer (view), both or either may be missing.
     btn: 'link' | 'unlink' | 'stop' | 'force' | ''. A phone link code (*3) comes out only when the hub is known not to be in the way. */
  function top(v, H) {
    var ok = H.net === 'ok', w = v ? words(v) : null, p = H.pend, j = H.job, on = pairOn(H), soon = H.now - Math.max(H.touched, !H.list.length ? 0 : H.ends ? Math.min(H.ends, H.now) : H.now) < LAG, end = H.ends ? [left(H.ends, H.now).t] : [];
    function card(cls, head, say, btn) { return { cls: cls, head: head, say: say, btn: btn || '', label: '', code: '', act: '', v: false }; }
    function plain(btn) { var o = { v: true, btn: btn || '' }; Object.keys(w).forEach(function (k) { o[k] = w[k]; }); return o; }
    function bare(o) { o.code = o.label = o.act = ''; return o; }
    if (p && p.kind === 'unlink' && (p.where === 'pair' || (on && (p.all || p.nodes.some(function (n) { return n === GRIZ || n === CORB; }))))) {
      return p.lost ? card('warn', 'Not sure it unlinked', ['The app lost contact with your hub. It is asking again.'].concat(end), 'unlink') : card('', 'Unlinking\u2026', p.slow ? ['Your hub is slow to answer. Still waiting.'] : []);
    }
    if (p && p.kind === 'link' && p.where === 'pair' && p.lost) return card('warn', 'Not sure it linked', ['The app lost contact with your hub right after your tap. It is asking again.', 'Don\u2019t link them by phone until it answers.'], 'stop');
    if (H.busy && j && j.where === 'pair') {
      if (!ok) return card('warn', 'Lost contact with your hub', ['It was still working on the link. The app is asking again.', 'Don\u2019t link them by phone until it answers.'], 'stop');
      return j.state === 'checking' ? card('', 'Checking for a loop\u2026', ['Your hub makes sure they aren\u2019t already joined another way.'], 'stop') : card('', 'Linking\u2026', ['This can take up to 30 seconds.'], 'stop');
    }
    if (p && p.kind === 'link' && p.where === 'pair') return card('', 'Asking your hub\u2026', p.slow ? ['Your hub is slow to answer. Still waiting.'] : [], 'stop');
    if (on && ok) {
      if (!H.links[GRIZ].up || !H.links[CORB].up) return card('warn', 'Not linked yet', ['Your node is still trying to reach ' + join([GRIZ, CORB].filter(function (n) { return !H.links[n].up; }).map(function (n) { return n === GRIZ ? 'Grizzly' : 'Corbett'; })) + '.'].concat(end), 'unlink');
      if (v && has(['direct', 'hubs', 'twice'], v.s)) return card('warn', 'Linked twice: audio loop', ['Your node links them, and they are linked ' + (v.s === 'hubs' ? 'through the hubs' : 'directly') + ' too. That can echo or lock up both repeaters.', 'Unlink your node now.'], 'unlink');
      return card('ok', 'Linked by your node', ['Talk on either one and you are heard on both.', 'To listen or talk here, tune the app to Grizzly or Corbett.'].concat(end), 'unlink');
    }
    if (on && !(v && v.at > H.at + LAG) && !(H.ends && H.now > H.ends + 60000)) return card('warn', 'Linked by your node at ' + clock(H.at), ['The app can\u2019t reach your hub now, so this may have changed.'].concat(end), '');
    if (!ok && v && v.hub) return card('warn', 'Linked by your node', ['AllStar shows your node on both. The app can\u2019t reach your hub, so it can\u2019t unlink them from here.', 'The link ends by itself when its time is up.'], '');
    if (ok && j && j.state === 'refused' && j.where === 'pair') {
      if (j.code === 'unknown') { if (!v || v.s === 'free' || v.s === 'unknown') return card('warn', 'Can\u2019t tell if this would make a loop', [REFUSE.unknown], j.mine ? 'force' : ''); }
      else if (j.code === 'joined') { if (!v || v.at < j.at + 60000) return card('warn', 'Already joined another way', ['Your hub found that they reach each other already. Linking again would make an audio loop, so nothing was linked.']); }
      else { var o = v && v.s === 'free' ? plain(H.ready ? 'link' : '') : w ? plain() : card('', 'Not linked by your node', []); o.cls = 'warn'; o.say = [REFUSE[j.code] || 'Your hub said no. Nothing was linked.'].concat(o.say); return H.list.length > 1 ? bare(o) : o; }
    }
    if (!v) return null;
    if (v.s === 'free') {
      /* AllStar's page runs behind. While the hub has, or may have, a hand in it, an older "not linked" proves nothing */
      if (ok ? H.list.length > 1 && v.at < H.newest + LAG : soon || H.busy || p) return card('warn', 'Can\u2019t tell if they are linked', [ok ? 'Your hub just linked other nodes, and AllStar\u2019s page can be a few minutes behind.' : 'Your hub had links or was just used, and the app can\u2019t reach it now.', 'So the app won\u2019t help link them until it can tell.']);
      if (!ok) return plain();
      if (H.busy || p) return bare(plain());
      if (!H.ready) return H.list.length > 1 ? bare(plain()) : plain();
      if (H.list.length + need(H).length > MOST) { var f = plain(); f.say = f.say.concat(['Your hub is full. Remove a node below first.']); return f; }
      return H.list.length > 1 ? bare(plain('link')) : plain('link');
    }
    if (ok && v.s === 'unknown' && v.why === 'ours') {
      if (H.list.length > 1) return card('warn', 'Can\u2019t tell if they are linked', ['Your hub is in the middle, and its links can\u2019t be followed from here. See your link hub below.']);
      if (H.last && has(H.last.nodes, GRIZ) && has(H.last.nodes, CORB) && H.now - H.last.at < LAG) return card('', 'Your node let go of them', ['That was at ' + clock(H.last.at) + '. AllStar\u2019s page can be a few minutes behind. The app looks again by itself.']);
    }
    return H.busy ? bare(plain()) : plain();
  }
  function allowed(call) { return has(WHO, String(call || '').toUpperCase()); }

  root.HoldenGriz = { check: check, look: look, words: words, allowed: allowed, hub: Hub, top: top, clean: clean, canLink: canLink, left: left, button: function () {}, close: function () {} };
  if (!root.document) return;

  /* ==== the screen ==== */
  var doc = root.document, box = null, E = {}, S = null, timer = 0, H = null, token = null, NAME = {};
  NAME[GRIZ] = 'Grizzly 147.040'; NAME[CORB] = 'Corbett 145.410'; NAME[KHUB] = 'K7RPT hub'; NAME[JHUB] = 'N7LF hub';
  var CSS = [
    '#griz{position:fixed;left:0;right:0;top:0;bottom:0;z-index:44;background:var(--bg);display:flex;flex-direction:column}#griz[hidden],#griz [hidden]{display:none}',
    '.gzb{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:10px 16px calc(24px + var(--sab))}.gzb>*{max-width:560px;margin-left:auto;margin-right:auto}',
    '.gzback{flex:none;width:48px;height:48px;margin-left:-10px;border:0;background:none;color:var(--sky);font-size:36px;font-weight:700;line-height:1;padding:0 0 4px}',
    '.gzpark{margin-bottom:10px;padding:8px 12px;border:2px solid var(--amber);border-radius:12px;color:var(--amber);font-weight:800;font-size:17px;text-align:center}',
    '.gzgo{display:block;width:100%;min-height:64px;margin:10px 0 4px;padding:10px 14px;border:2px solid var(--bd2,var(--bd));border-radius:14px;background:var(--panel2);text-align:left;overflow-wrap:anywhere}',
    '.gzgo b{display:block;font-size:20px;line-height:1.2;color:var(--sky)}.gzgo span{display:block;font-size:15px;line-height:1.3;color:var(--mut)}',
    '.gzc{padding:14px;border:2px solid var(--bd2,var(--bd));border-radius:14px;background:var(--panel)}.gzc.ok{border-color:var(--green)}.gzc.warn{border-color:var(--amber)}',
    '.gzc h3{margin:0;font-size:25px;line-height:1.15;overflow-wrap:anywhere}.gzc.ok h3{color:var(--green)}.gzc.warn h3{color:var(--amber)}.gzc h3:focus,#gzh:focus{outline:none}',
    '.gzt{margin:22px auto 8px;font-size:19px;line-height:1.2;font-weight:800}.gzpark+.gzt{margin-top:12px}',
    '#griz p{margin:8px auto;font-size:18px;line-height:1.35;overflow-wrap:anywhere}#griz p.m,.gzn{font-size:16px;color:var(--mut)}.gzn{padding:8px 0}#griz p.w{color:var(--amber);font-weight:700}',
    '#griz .gzw{display:block;width:100%;min-height:56px;margin:12px auto 0;font-size:18px}#griz a.gzw{display:grid;place-items:center;box-sizing:border-box;border:2px solid var(--green);border-radius:12px;color:var(--green);font-weight:800;text-decoration:none}',
    '#griz .gzbig{min-height:64px;font-size:22px}#griz .gzred{border:2px solid var(--red);color:var(--tx)}#griz button:disabled{opacity:.55}',
    '.gzl{margin:10px 0 0;padding:0;list-style:none}.gzl li{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--bd)}.gzl div{flex:1 1 auto;min-width:0;font-size:18px;font-weight:700;line-height:1.25;overflow-wrap:anywhere}',
    '.gzl small{display:block;font-size:15px;font-weight:400;color:var(--mut)}#griz .gzl .b{flex:none;padding:10px 12px}',
    '.gzhr{margin:12px 0 0;padding:0;border:0;min-width:0}.gzhr legend{padding:0;margin-bottom:6px;font-size:16px;color:var(--mut)}.gzhr>div{display:flex;gap:8px}.gzhr label,#griz .gzhr .b{position:relative;flex:1 1 0;min-width:0;min-height:52px;padding:4px;display:grid;place-items:center;border:2px solid var(--bd2,var(--bd));border-radius:12px;font-size:17px;font-weight:700;text-align:center}',
    '.gzhr input{position:absolute;opacity:0;width:100%;height:100%;margin:0}.gzhr label.on{border-color:var(--sky);background:var(--panel2);color:var(--sky)}.gzhr label:focus-within{outline:3px solid var(--sky);outline-offset:2px}',
    '#gzq{display:block;box-sizing:border-box;width:100%;min-height:52px;margin:6px 0 0;padding:8px 12px;font-size:18px}.gzadd>label{display:block;font-size:18px;font-weight:700}.gzadd{margin-top:12px;padding-top:12px;border-top:1px solid var(--bd)}',
    '.gzd{margin:12px auto 0}.gzd summary{min-height:48px;display:flex;align-items:center;gap:8px;font-size:18px;font-weight:700;color:var(--sky);cursor:pointer;list-style:none}.gzd summary::-webkit-details-marker{display:none}.gzd summary:before{content:"\\203A";font-size:26px;width:16px}.gzd[open] summary:before{transform:rotate(90deg)}',
    '.gzs{margin:14px auto 0;padding:0;list-style:none;counter-reset:s}.gzs li{counter-increment:s;padding:10px 0 10px 34px;border-top:1px solid var(--bd);position:relative;font-size:18px;line-height:1.35}',
    '.gzs li:before{content:counter(s);position:absolute;left:4px;font-weight:800;color:var(--sky)}.gzs b{display:block;font-family:var(--mono);font-size:clamp(32px,10vw,44px);line-height:1.15}'].join('\n');
  function add(host, tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; if (host) host.appendChild(e); return e; }
  function btn(host, cls, text, go, key) { var b = add(host, 'button', 'b gzw' + (cls ? ' ' + cls : ''), text); b.onclick = go; if (key) b.dataset.k = key; return b; }
  function put(e, t) { if (e.textContent !== t) e.textContent = t; }      // written only when it changes: a screen reader hears it once
  function focus(e) { try { e.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } }
  function online() { return root.navigator.onLine !== false; }
  function spell(code) { return code.replace('*', 'star ').replace(/\d/g, '$& ').trim(); }
  function name(n) { return NAME[n] || 'Node ' + n; }
  function hrs(h) { return h + (h === 1 ? ' hour' : ' hours'); }

  function run() {
    if (!S || S.busy || !online() || !root.HoldenASL) { paint(); return; }
    var my = S, A = root.HoldenASL; S.busy = true; S.tried = Date.now(); paint();
    check(function (n) { return S === my ? look(A, n) : Promise.resolve(null); }).catch(function () { return { s: 'unknown', why: 'silent', g: [], c: [] }; })
      .then(function (v) { if (S !== my) return; S.busy = false; v.at = S.tried; S.v = v; S.at = Date.now(); paint(); });      // v.at = when it was asked: nothing later is in it
  }
  function fresh() { return S.v && online() && Date.now() - S.at < HOLD; }      // an old answer must not leave a link code on the screen
  function step(u, text, code) { var l = add(u, 'li', '', text), b; if (code) { b = add(l, 'b', '', code); b.setAttribute('aria-hidden', 'true'); add(l, 'span', 'sr', spell(code)); } return l; }

  /* how long: 1, 4 or 12 hours. go = the button whose words follow the choice */
  function hours(host, legend, go) {
    var f = add(host, 'fieldset', 'gzhr'), d; add(f, 'legend', '', legend); d = add(f, 'div');
    function mark() { Array.prototype.forEach.call(d.children, function (l) { l.className = l.firstChild.checked ? 'on' : ''; }); go().textContent = 'Link for ' + hrs(S.hours); }
    [1, 4, 12].forEach(function (h) { var l = add(d, 'label'), i = add(l, 'input'); i.type = 'radio'; i.name = 'gzhours'; i.checked = S.hours === h; i.dataset.k = 'h' + h; l.appendChild(doc.createTextNode(hrs(h))); i.onchange = function () { S.hours = h; mark(); }; });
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
    var now = Date.now(), wait = now - S.tried < AGAIN, h = H.view(), v = fresh() ? S.v : null, o = top(v, h), ready = h.net === 'ok' && h.ready;
    put(E.again, S.busy ? 'Checking\u2026' : wait ? 'Just checked' : 'Check again'); E.again.disabled = S.busy || !online() || wait;
    if (S.ask && !(o && o.btn === 'link')) S.ask = false;
    paintPair(o, h); paintPhone(o, h, ready); paintHub(h, ready); paintAdd(h, ready);
  }
  function paintPair(o, h) {
    var key = JSON.stringify([o, o && o.v ? S.at : 0, S.busy && !o, online(), S.ask, h.note, S.ask && h.list]), c = E.card;
    if (key === S.key) return;
    S.key = key;
    keep(c, function () {
      c.textContent = ''; c.className = 'gzc ' + (o ? o.cls : '');
      var t = o ? o.head : S.busy ? 'Checking\u2026' : online() ? 'Check again to see' : 'No signal', say = o ? o.say : [], b, mark;
      if (S.ask) {
        var others = h.list.filter(function (n) { return n !== GRIZ && n !== CORB; });
        t = 'Link Grizzly and Corbett?';
        say = say.slice(); if (others.length) say.push('It also joins what is on your hub now: ' + join(others.map(name)) + '.');
      }
      add(c, 'h3', '', t).tabIndex = -1;
      say.forEach(function (x) { add(c, 'p', '', x); });
      if (h.note && h.note.where === 'pair') add(c, 'p', 'w', NOTE[h.note.k]);
      if (!o && !S.busy) add(c, 'p', '', online() ? 'The last check is too old to trust.' : 'This needs the internet.');
      if (S.ask) {
        mark = hours(c, 'The link ends by itself after:', function () { return b; });
        b = btn(c, 'go gzbig', '', function () { S.ask = false; if (!H.link(need(H.view()), S.hours, false, 'pair')) paint(); }, 'go'); mark();
        btn(c, '', 'Cancel', function () { S.ask = false; paint(); }, 'no');
      } else if (o && o.btn === 'link') btn(c, 'go gzbig', 'Link', function () { S.ask = true; S.hours = 4; paint(); focus(E.card.querySelector('h3')); }, 'link');
      else if (o && o.btn === 'unlink') btn(c, 'gzbig gzred', 'Unlink', function () { H.unlink([GRIZ, CORB], 'pair'); }, 'unlink');
      else if (o && o.btn === 'stop') btn(c, 'gzred', 'Stop', function () { var x = h.busy && h.job ? h.job : h.pend; H.unlink(x ? x.nodes : [GRIZ, CORB], 'pair'); }, 'stop');      // only what this tap asked for: a node that was there before stays
      else if (o && o.btn === 'force') force(c, h, 'pair');
      if (o && o.v) add(c, 'p', 'm', 'Checked ' + clock(S.at) + '. AllStar\u2019s status can be a minute or two behind.');
      put(E.sr, t + (say.length ? '. ' + say.join(' ') : '') + (h.note && h.note.where === 'pair' ? ' ' + NOTE[h.note.k] : ''));
    });
  }
  function force(c, h, where) {      // the second, plain question. The nodes and hours are the ones he asked for
    var j = h.job; add(c, 'p', '', 'Link anyway?');
    btn(c, 'gzred', 'Link anyway', function () { H.link(j.nodes, j.hours, true, where); }, 'force'); btn(c, '', 'Don\u2019t link', H.forget, 'no');
  }
  function paintPhone(w, h, ready) {
    var key = w && w.code ? w.code + w.label : '', gone = !ready && h.net !== 'wait';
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
  var LAST = { loop: 'A second way round showed up, so your hub dropped ', time: 'Time ran out, so your hub dropped ', off: 'Your hub was switched off and dropped ', restart: 'Your hub restarted and dropped ' };
  function paintHub(h, ready) {
    var c = E.hub, ok = h.net === 'ok', p = h.pend, j = h.job && h.job.where === 'hub' ? h.job : null, n = h.list.length, up = h.list.filter(function (x) { return h.links[x].up; }).length, t, say = [], cls = '', warn = '', l = h.ends && n ? left(h.ends, h.now) : null;
    if (!ok) { t = AWAY[h.net]; cls = h.net === 'wait' ? '' : 'warn'; say = t[1] ? [t[1]] : []; t = t[0]; if (n) say.push('Last seen on it at ' + clock(h.at) + ': ' + join(h.list.map(name)) + '.'); }
    else if (!h.ready) { t = DOWN[h.why] || DOWN['']; cls = 'warn'; say = [t[1]]; t = t[0]; }
    else { t = !n ? 'Ready. Nothing linked.' : up < n ? up + ' of ' + n + ' linked so far' : n + (n === 1 ? ' node linked' : ' nodes linked'); if (n === 1 && up) say.push('One node alone is joined to nothing. Add another.'); }
    if (p && p.kind === 'link' && p.where === 'hub') { t = p.lost ? 'Not sure it linked' : 'Asking your hub\u2026'; say = p.lost ? ['The app lost contact right after your tap. It is asking again.'] : p.slow ? ['Your hub is slow to answer. Still waiting.'] : []; }
    else if (ok && h.busy && j) { t = j.state === 'checking' ? 'Checking for a loop\u2026' : 'Linking\u2026'; say = [join(j.nodes.map(name)) + (j.state === 'linking' ? '. This can take up to 30 seconds.' : '.')]; }
    else if (p && p.kind === 'unlink') { t = p.lost ? 'Not sure it unlinked' : 'Unlinking\u2026'; if (p.lost) say = ['The app lost contact with your hub. It is asking again.']; }
    if (h.note && h.note.where === 'hub') warn = NOTE[h.note.k];
    else if (ok && j && j.state === 'refused') { warn = join(j.nodes.map(name)) + ': ' + (j.code === 'unknown' ? 'can\u2019t tell if this would make a loop.' : REFUSE[j.code] || 'Your hub said no. Nothing was linked.'); }
    else if (ok && h.last && LAST[h.last.code] && h.now - h.last.at < 43200000 && !h.busy && h.last.at > h.newest) warn = LAST[h.last.code] + (join(h.last.nodes.map(name)) || 'its links') + ' at ' + clock(h.last.at) + '.';
    var key = JSON.stringify([t, say, cls, warn, ok, h.busy, h.links, h.list.map(name), !!l, p && [p.kind, p.nodes, p.all, p.lost], j, S.more, h.net]);
    if (key !== S.hkey) {
      S.hkey = key;
      keep(c, function () {
        c.textContent = ''; c.className = 'gzc ' + cls; add(c, 'h3', '', t).tabIndex = -1;
        say.forEach(function (x) { add(c, 'p', '', x); }); if (warn) add(c, 'p', 'w', warn);
        if (ok && j && j.state === 'refused' && j.code === 'unknown' && j.mine) { add(c, 'p', '', REFUSE.unknown); force(c, h, 'hub'); }
        if (ok && h.busy && j) btn(c, 'gzred', 'Stop', function () { H.unlink(j.nodes, 'hub'); }, 'stop');
        var off = !!(p && p.kind === 'unlink' && !p.lost), u = n && ok ? add(c, 'ul', 'gzl') : null;
        if (u) h.list.forEach(function (x) {
          var li = add(u, 'li'), d = add(li, 'div', '', name(x)), k = h.links[x], b = add(li, 'button', 'b', 'Remove');
          add(d, 'small', '', (NAME[x] ? 'Node ' + x + ' \u00B7 ' : '') + (k.up ? 'linked ' + clock(k.since) : 'connecting\u2026'));
          b.setAttribute('aria-label', 'Remove ' + name(x)); b.dataset.k = 'r' + x; b.disabled = off; b.onclick = function () { H.unlink([x], 'hub'); };
        });
        E.left = l ? add(c, 'p') : null;
        if (l && ok) {
          if (S.more) { var f = add(c, 'fieldset', 'gzhr'), d2; add(f, 'legend', '', 'From now, keep it linked for:'); d2 = add(f, 'div');
            [1, 4, 12].forEach(function (x) { var b = add(d2, 'button', 'b', hrs(x)); b.dataset.k = 'x' + x; b.disabled = !!p; b.onclick = function () { S.more = false; H.extend(x); }; }); }
          else btn(c, '', 'Extend or change the time', function () { S.more = true; paint(); focus(E.hub.querySelector('[data-k="x1"]')); }, 'more').disabled = !!p;
        }
        if (u) btn(c, 'gzred', 'Unlink all', function () { H.unlink(null, 'hub'); }, 'all').disabled = off;
        if (h.net === 'lost') btn(c, '', 'Try your hub again', function () { H.look(); }, 'try');
        put(E.sr2, 'Your link hub: ' + t + ' ' + say.join(' ') + (warn ? ' ' + warn : ''));
      });
    }
    if (E.left && l) { put(E.left, l.t); E.left.className = l.low ? 'w' : ''; }
    if (ok && h.list.some(function (x) { return !NAME[x]; })) learn();
  }
  function rowName(r) { return root.HoldenFind ? root.HoldenFind.fromAsl(r).name : [r.city, r.call].filter(Boolean).join(' '); }
  var LIST = 'asldir.txt?v=20261223';
  function learn() {      // names for nodes that are on the hub already: our own copy of the public list, nothing is asked outside
    if (S.names || !root.HoldenASL) return; S.names = true; var my = S;
    root.HoldenASL.load(LIST).then(function (all) { if (S !== my) return; H.view().list.forEach(function (n) { if (!NAME[n]) all.forEach(function (r) { if (r.node === n) NAME[n] = rowName(r); }); }); paint(); }, function () { /* numbers do */ });
  }

  /* ---- add a node. It keeps its own elements, so a new status never takes the words he is typing ---- */
  function paintAdd(h, ready) {
    var can = ready && !h.busy && !h.pend && h.list.length < MOST;
    E.addb.hidden = !can || S.add; E.add.hidden = !can || !S.add;
    if (can && S.pick && h.links[S.pick.node]) { S.pick = null; S.add = false; E.q.value = ''; E.addb.hidden = false; E.add.hidden = true; }
    var key = JSON.stringify([S.pick, h.list, S.add]); if (key === S.akey) return; S.akey = key;
    keep(E.pick, function () {
      var x = S.pick, b, mark; E.pick.textContent = ''; E.find.hidden = !!x; if (!x) return;
      add(E.pick, 'h3', '', x.name).tabIndex = -1; add(E.pick, 'p', 'm', [x.name.indexOf(x.place) < 0 && x.place, 'Node ' + x.node].filter(Boolean).join(' \u00B7 ')); add(E.pick, 'p', '', x.say);
      if (h.list.length) add(E.pick, 'p', '', 'It would be joined to ' + join(h.list.map(name)) + ' and everything linked there. Listen first.');
      mark = hours(E.pick, h.list.length ? 'Your whole hub then ends after:' : 'The link ends by itself after:', function () { return b; });
      b = btn(E.pick, 'go gzbig', '', function () { NAME[x.node] = NAME[x.node] || x.name; if (H.link([x.node], S.hours, false, 'hub')) { S.pick = null; S.add = false; E.q.value = ''; search(); paint(); focus(E.hub.querySelector('h3')); } }, 'go'); mark();
      btn(E.pick, '', 'Pick another', function () { S.pick = null; paint(); focus(E.q); }, 'no');
    });
  }
  function pick(r) {
    var A = root.HoldenASL, my = S, x = S.pick = { node: r.node, name: NAME[r.node] || (r.call ? rowName(r) : 'Node ' + r.node), place: r.city || '', say: 'Checking what is linked behind it\u2026' };
    S.hours = 4; paint(); focus(E.pick.querySelector('h3'));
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

  function tick(e) { if (!S || doc.hidden) return; var back = e && e.type !== undefined, busy = S.v && S.v.why === 'busy'; if (back) H.wake(); if (Date.now() - S.tried > (back || busy ? AGAIN : EVERY)) run(); else paint(); }      // back from the call: look again
  function build() {
    var t, s; add(doc.head, 'style', '', CSS);
    box = add(null, 'div'); box.id = 'griz'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'gzh');
    t = add(add(box, 'div', 'fdtop'), 'div', 'fdhd'); t.style.marginBottom = '0';
    s = add(t, 'button', 'gzback', '\u2039'); s.setAttribute('aria-label', 'Back'); s.onclick = back;
    E.h = add(t, 'h2', '', 'Link repeaters'); E.h.id = 'gzh'; E.h.tabIndex = -1;
    E.sr = add(box, 'div', 'sr'); E.sr.setAttribute('role', 'status'); E.sr2 = add(box, 'div', 'sr'); E.sr2.setAttribute('role', 'status');
    s = add(box, 'div', 'gzb'); add(s, 'div', 'gzpark', 'Do this while parked');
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
    H = Hub({ fetch: function (u, o) { return root.fetch(u, o); }, token: function (f) { return token ? token(f) : null; }, now: function () { return Date.now(); }, set: function (f, ms) { return root.setTimeout(f, ms); }, clear: function (t) { root.clearTimeout(t); },
      online: online, visible: function () { return !doc.hidden; }, change: paint, rid: rid });
    root.addEventListener('offline', tick); root.addEventListener('online', tick); doc.addEventListener('visibilitychange', tick);
  }
  function rid() { var a = new Uint8Array(12), s = 'app-'; root.crypto.getRandomValues(a); a.forEach(function (x) { s += ('0' + x.toString(16)).slice(-2); }); return s; }
  function open() { S = { v: null, at: 0, tried: 0, busy: false, key: null, hkey: null, akey: null, how: null, gone: null, ask: false, hours: 4, more: false, add: false, pick: null, typed: 0, names: false }; E.q.value = ''; E.res.textContent = ''; box.hidden = false; focus(E.h); clearInterval(timer); timer = setInterval(tick, 5000); H.open(); run(); }
  function close() { if (!S) return; S = null; H.close(); clearInterval(timer); box.hidden = true; [E.card, E.steps, E.hub, E.pick, E.res, E.sr, E.sr2].forEach(function (e) { e.textContent = ''; }); E.left = null; }
  function back() { close(); var g = doc.querySelector('[data-fk="griz"]'); if (g) focus(g); }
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
    if (!box) build();
    token = typeof tok === 'function' ? tok : null;
    var b = add(host, 'button', 'gzgo'); b.dataset.fk = 'griz'; add(b, 'b', '', 'Link repeaters'); add(b, 'span', '', 'Grizzly and Corbett, and your own link hub'); b.onclick = open;
  };
  root.HoldenGriz.close = close;
})(typeof window !== 'undefined' ? window : globalThis);
