/* The call record and replay (12-26, step 2). No looks here: console.js draws it, index.html feeds it, the Monitor window reads
   localStorage dmr_calls. It never sends anything and never touches push-to-talk, and no fault in here may stop the page that
   calls it: every function below is wrapped.
   - Every call this page is told about becomes a row. The words are kept 24 h on this PC; the SOUND only in memory, the last
     10 minutes of talk, never on disk.
   - The family channels are also recorded on the home server. For an account the server lets listen, those recordings fill in
     what this page did not hear (it was closed, or on another network). Anyone else gets 401 and simply has no such rows.
   - Missed = somebody else on a HOLDEN channel that this PC did not play for him, and he has not talked there since.
   - Replay goes into the same volume and speakers as live sound. It never goes through playPcm, or it would count as somebody
     talking and block his talk key. Talking, a live call and a phone call each stop it. */
(function () {
  'use strict';
  var DAY = 864e5, MAXFAM = 400, MAXREST = 200, MAXSND = 600 * 8000, IDLE = 300, KEY = 'dmr_calls';
  var ARCH = 'https://kj7dts-server.tail34c6a5.ts.net/hdmrarchive';
  /* the server's letters. Its own names for A and B are the old ones, so only the letter counts. L = linked repeaters: no caller, no node */
  var CHAN = { A: ['tgif', 33611], B: ['holden', 33611], H: ['holden', 773786], P: ['holden', 773786], C: ['holden', 773788], L: ['asl', 0] };
  var env = null, who = '', rows = [], local = [], only = {}, recs = {}, names = {}, cur = null, total = 0, seq = 0, subs = [], saveT = null, sayT = null, seenAt = 0, onPh = false;
  var gen = 0, archOff = false, archBusy = false, archT = null, okAt = 0, tryAt = 0, sk = {}, held = false, tick = Date.now(), mono = Date.now() - performance.now(), epoch = 1, knew = '', clr = null;
  /* rows = what is shown, newest first: local (this page heard it, was told of it or sent it) and only (known from a recording alone).
     recs = the recordings of the last 24 h as the server gave them. Which belongs to which is worked out afresh in fuse(). */
  function str(v, n) { return String(v == null ? '' : v).replace(/[\x00-\x1f]/g, ' ').trim().slice(0, n); }
  function pair(r) { return r.tg === 33611 && (r.net === 'holden' || r.net === 'tgif'); }          // HOLDEN 1 and HOLDEN 2, which can be patched together
  function family(r) { return pair(r) || (r.net === 'holden' && r.tg !== 9990); }
  function changed() { if (!sayT) sayT = setTimeout(function () { sayT = null; subs.forEach(function (f) { try { f(); } catch (e) {} }); }, 0);
    if (!saveT) saveT = setTimeout(save, 1000); }
  function save() { clearTimeout(saveT); saveT = null; if (!who) return; try { localStorage.setItem(KEY, JSON.stringify({ v: 1, who: who, at: Date.now(), seen: seenAt, clr: clr, nm: book(), sk: sk, epoch: epoch, rows: rows.map(function (r) {
    return { id: r.id, t: r.t, s: r.s, live: r === cur ? 1 : 0, net: r.net, tg: r.tg, ch: r.ch, call: r.call, name: r.name, town: r.town, me: r.me ? 1 : 0, play: canReplay(r) ? 1 : 0, loc: r.loc, tx: r.tx, told: r.told, ep: r.loc ? r.ep : undefined, hd: r.hd, sn: r.sn, rec: r.rec.length ? r.rec : undefined }; }) })); } catch (e) {} }
  function canReplay(r) { return !!(r && r !== cur && (r.n || (r.rec.length && !archOff))); }
  function drop(r) { total -= r.n; r.n = 0; r.snd = null; }
  /* 24 hours; a busy talkgroup or a long net on the linked repeaters never pushes the family's calls out */
  function prune() { var old = Date.now() - DAY, f = 0, o = 0, was = rows.length; rows = rows.filter(function (r) { var ok = r === cur || (r.t >= old && (family(r) ? ++f <= MAXFAM : ++o <= MAXREST)); if (!ok) { drop(r); r.gone = true; } return ok; }); if (rows.length === was) return false;
    local = local.filter(function (r) { return !r.gone; }); for (var k in only) if (only[k].gone) delete only[k]; return true; }
  function add(r) { var i = 0; while (i < rows.length && rows[i].t > r.t) i++; rows.splice(i, 0, r); local.push(r); return r; }
  function row(t, net, tg, call, name, town) { call = str(call, 16); var r = { id: t.toString(36) + '-' + (++seq), t: t, s: 0, net: net, tg: +tg || 0, ch: str(env.chan(net, +tg || 0), 24), call: call, name: str(name, 30), town: str(town, 40), me: !!call && call === who, last: t, loc: 1, tx: 0, told: 0, hd: 0, sn: 0, n: 0, snd: null, rec: [], ep: epoch };
    named(r); return r; }
  /* recordings have no name or town: they come from another call of the same person */
  /* A recording carries only the callsign. The name and town come from when that person was last heard live, kept longer than the calls themselves. */
  function named(r) { if (!r.call) return; var k = names[r.call], neu = false; if (!k) k = names[r.call] = { name: str(env.nameOf && env.nameOf(r.call), 30), town: '' };
    if (r.name && r.name !== k.name) { k.name = r.name; neu = true; } if (r.town && r.town !== k.town) { k.town = r.town; neu = true; } r.name = r.name || k.name; r.town = r.town || k.town;
    if (neu) rows.forEach(function (x) { if (x.call === r.call) { x.name = x.name || k.name; x.town = x.town || k.town; } }); }
  function book() { var o = {}, n = 0; rows.forEach(function (r) { if (r.call && names[r.call]) o[r.call] = 1; }); Object.keys(names).reverse().forEach(function (c) { if (!o[c] && n < 200 && (names[c].name || names[c].town)) { o[c] = 1; n++; } }); for (var c in o) o[c] = [names[c].name, names[c].town]; return o; }
  /* a call ends when it was last heard, not now: the PC may have slept in between */
  function close() { stepped(); if (!cur) return; var r = cur; r.s = Math.max(1, Math.round(((r.tx ? Math.min(Date.now(), r.t + 3e5) : r.last) - r.t) / 1000)); cur = null; changed(); if (held) { held = false; clearTimeout(archT); archT = setTimeout(pull, 10e3); }
    if (r.hd && family(r)) Promise.resolve(env.idle()).then(function (s) { if (typeof s === 'number' && s > IDLE + r.s) { r.hd = 0; changed(); } }).catch(function () {}); }      // played to an empty room (only the PC app can tell)
  function begin(net, tg, call, name, town, sent) { close(); var now = Date.now(), was = !sent && rows.find(function (r) { return now - r.last < 20000 && r.loc && !r.tx && r.net === net && r.tg === tg && (!call || !r.call || r.call === call) && (r.told ? !r.s : !call && now - r.last < 5000); });
    if (was) { cur = was; cur.told = 0; cur.s = 0; cur.last = now; cur.call = cur.call || call; cur.me = !!cur.call && cur.call === who; }                      // he went to a channel in the middle of a call, or the sound paused: the same call goes on
    else cur = add(row(now, net, tg, call, name, town)); prune(); changed(); }

  /* ---- what the page tells ---- */
  function talker(m, onMine) {
    if (!who || !m || !m.who) return; var net = String(m.net || ''), tg = +m.tg || 0, w = str(m.who, 16), now = Date.now();
    if (onMine) {
      stop('live'); if (cur && cur.tx) return;
      if (!(cur && cur.net === net && cur.tg === tg && now - cur.last < 5000 && (cur.call === w || (!cur.call && now - cur.t < 2000)))) begin(net, tg, w, m.name, m.qth);
      cur.last = now; cur.call = w; cur.name = str(m.name, 30) || cur.name; cur.town = str(m.qth, 40) || cur.town; cur.me = w === who; named(cur); changed();
      return;
    }
    for (var i = 0; i < rows.length && now - rows[i].t < 6e5; i++) { var r = rows[i]; if (r.loc && r.net === net && r.tg === tg && r.call === w && now - r.last < (r.told ? 15000 : 2000)) { r.last = now; return; } }      // told again about the same call
    add(row(now, net, tg, w, m.name, m.qth)).told = 1; prune(); changed();
  }
  function pcm(i16, net, tg) {
    if (!who || !i16.length) return; stop('live'); var now = Date.now(); tg = +tg || 0;
    if (cur && cur.tx) return;
    if (!cur || cur.net !== net || cur.tg !== tg || now - cur.last > 5000) begin(net, tg, '', '', '');
    cur.last = now; if (!onPh && env.loud()) cur.hd = 1;
    (cur.snd || (cur.snd = [])).push(i16); cur.n += i16.length; total += i16.length; if (total <= MAXSND) return;
    for (var i = rows.length - 1; total > MAXSND && i >= 0; i--) if (rows[i].n && rows[i] !== cur) drop(rows[i]);
    while (total > MAXSND && cur.snd.length > 1) { var x = cur.snd.shift().length; cur.n -= x; total -= x; }                          // one very long over: its last 10 minutes
  }
  function idle() { if (cur && !cur.tx) close(); }
  function tx(on, net, tg) { if (!who) return; if (on) { stop('talk'); begin(net, +tg || 0, who, '', '', true); cur.tx = 1; } else if (cur && cur.tx) close(); }
  function phone(on) { on = !!on; if (on && !onPh) stop('phone'); onPh = on; }

  /* ---- missed ---- */
  /* he answered: sent from here, or recorded under his call. His call alone proves nothing: Radio's spoken answers go out under it too */
  function mine(r) { return !!(r.tx || (r.me && r.rec.length && r.rec[0][3] !== 'L')); }
  function missed() { var said = {}, out = []; rows.forEach(function (r) { var k = r.net + '-' + r.tg; if (mine(r)) { said[k] = 1; if (r.pt) said['holden-33611'] = said['tgif-33611'] = 1; return; }
    if (r !== cur && !r.me && !said[k] && !(r.pt && (said['holden-33611'] || said['tgif-33611'])) && !r.hd && !r.sn && r.t > seenAt && family(r) && shown(r)) out.push(r); }); return out; }
  /* Clear only takes the list off his screen: clr = [when, the call that was running then, when it was cleared before]. The recordings stay. */
  function shown(r) { return !clr || r === cur || r.t > clr[0] || r.id === clr[1]; }
  function wipe() { clr = [Date.now(), cur ? cur.id : '', clr]; if (clr[2]) clr[2] = [clr[2][0], clr[2][1], null]; changed(); }
  function unwipe() { if (clr) { clr = clr[2] || null; changed(); } }
  function wiped() { return clr ? clr[0] : 0; }
  function missedCount() { var k = {}; missed().forEach(function (r) { k[(r.pt ? 'p' : r.net + r.tg) + r.call] = 1; }); return Object.keys(k).length; }
  function seen() { var l = missed(); l.forEach(function (r) { r.sn = 1; }); if (l.length) changed(); }          // only what he was shown: one that is fetched later still counts
  /* can "none missed" be said? 'off' = this account may not hear the recordings, 'wait' = not reached (lately) */
  function known() { return archOff ? 'off' : Date.now() - okAt > 9e5 ? 'wait' : 'ok'; }

  /* ---- the recordings ---- */
  var dayF = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
  function ask(path, g, force, sig) { return Promise.resolve(env.token(!!force)).then(function (tok) { if (!tok || g !== gen || (sig && sig.aborted)) throw new Error('not signed in');
    var c = new AbortController(), off = function () { c.abort(); }, t = setTimeout(off, 20000); if (sig) sig.addEventListener('abort', off);
    return fetch(ARCH + path, { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store', signal: c.signal }).then(function (r) {
      if (g !== gen) throw new Error('signed off');
      if (r.status === 401 && !force) return ask(path, g, true, sig);
      if (r.status === 401) { archOff = true; clearTimeout(archT); changed(); }
      if (!r.ok) { var e = new Error('HTTP ' + r.status); e.code = r.status; throw e; } return /^\/audio/.test(path) ? r.arrayBuffer() : r.json(); }).finally(function () { clearTimeout(t); if (sig) sig.removeEventListener('abort', off); }); }); }
  /* for the Recordings window (recordings.js): the same address, sign-in and time limit. Nothing is asked for anybody who is not signed on */
  function read(path, sig) { return who ? ask(path, gen, false, sig) : Promise.reject(new Error('not signed in')); }
  function pull() {
    if (!who || archOff || archBusy) return; archBusy = true; clearTimeout(archT); var now = tryAt = Date.now(), g = gen, days = [], ok = false;
    for (var t = Math.max(okAt - 9e5, now - DAY); t < now; t += 6 * 36e5) if (days.indexOf(dayF.format(t)) < 0) days.push(dayF.format(t));       // every day since it last worked
    if (days.indexOf(dayF.format(now)) < 0) days.push(dayF.format(now));
    days.reduce(function (p, d) { return p.then(function () { return ask('/overs?day=' + d, g); }).then(function (j) { if (g === gen) merge((j && j.overs) || []); }); }, Promise.resolve())
      .then(function () { ok = true; }, function () {}).then(function () { if (g !== gen) return; archBusy = false; if (ok) { okAt = now; changed(); } clearTimeout(archT); if (!archOff) archT = setTimeout(pull, ok ? 300e3 : 60e3); if (!ok) changed(); });
  }
  function back() { if (who && Date.now() - tryAt > 60e3) pull(); }
  function merge(list) {
    var now = Date.now(), nL = 0;
    list.forEach(function (o) {
      var c = o && CHAN[o.chan], id = o && String(o.id || ''), end = o && (+o.air_ts || +o.ts), d = Math.max(0, +(o && o.dur) || 0), w = o && str(o.talker, 16);
      if (!c || !id || !(end > 0) || !env.has(c[0], c[1]) || (o.chan === 'L' && ++nL > 150)) return;
      recs[id] = { id: id, t: Math.round((end - d) * 1000), d: d, ch: o.chan, call: w, wait: !w && o.chan !== 'L' && o.state === 'pending' };          // wait: no name yet, ask again next time
    });
    for (var k in recs) if (recs[k].t < now - DAY - 6e4) delete recs[k];
    fuse(); changed();
  }
  /* What was said, from the recordings alone (all on the server's clock): the parts of one long over are one, and while HOLDEN 1 and 2
     are patched together the same over is recorded on both. */
  function overs() {
    var now = Date.now(), out = []; Object.keys(recs).map(function (k) { return recs[k]; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (o) {
      if (o.wait && now - o.t < 6e5) return; var c = CHAN[o.ch];
      for (var i = out.length - 1, n = 0; i >= 0 && n < 12; i--, n++) { var v = out[i]; if (!o.call || v.call !== o.call) continue;
        if (v.ch !== o.ch && /^[AB]$/.test(v.ch) && /^[AB]$/.test(o.ch) && Math.min(v.end, o.t + o.d * 1000) - Math.max(v.t, o.t) > 500 * Math.min(o.d, (v.end - v.t) / 1000)) { v.pt = 1; return; }          // nobody talks over himself: it is the same over
        if (v.ch === o.ch && o.t - v.end > -500 && o.t - v.end < 1200) { v.parts.push(o); v.end = o.t + o.d * 1000; return; } }
      out.push({ net: c[0], tg: c[1], ch: o.ch, call: o.call, t: o.t, end: o.t + o.d * 1000, parts: [o], pt: 0 }); });
    return out;
  }
  /* This PC's clock can be off, and Windows can set it at any time (also while the app is closed). So the difference to the server is
     measured for each stretch between two such moments (epoch), and a call's start is read on the server's clock with its own stretch's. */
  function stepped() { var m = Date.now() - performance.now(), d = m - mono; if (Math.abs(d) <= 2000) return; mono = m; epoch++; if (cur) { cur.ep = epoch; if (Math.abs(d) < 60e3) { cur.t += d; cur.last += d; } } }
  function skew(ep) { for (var d = 0; d <= epoch; d++) { if (sk[ep - d] !== undefined) return sk[ep - d]; if (sk[ep + d] !== undefined) return sk[ep + d]; } return 0; }
  function at(l) { return l.t + skew(l.ep); }
  function fits(l, o) { if (l.call && o.call && l.call !== o.call) return 0; if (o.ch === 'L') return l.net === 'asl' ? 1 : 0; return l.net === o.net && l.tg === o.tg ? 1 : pair(l) && pair(o) ? 2 : 0; }
  /* How far this PC's clock is off the server's: the difference that lines up most of the calls both know, by start and by length */
  function measure(ov, ep) {
    var now = Date.now(), S = local.filter(function (l) { return l !== cur && !l.told && l.s >= 2 && l.call && (l.tx || !l.me) && family(l) && l.ep === ep && l.t + l.s * 1000 < now - 30e3; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 12), D = S.map(function (l) {
      return ov.filter(function (o) { return fits(l, o) && o.call && Math.abs(o.t - l.t) < 30e3 && Math.abs((o.end - o.t) / 1000 - l.s) <= 2; }).map(function (o) { return o.t - l.t; }); });
    function score(c) { return D.filter(function (d) { return d.some(function (x) { return Math.abs(x - c) <= 1500; }); }).length; }
    var best = null, all = [], prior = skew(ep);          // on a draw the difference that held before wins
    D.forEach(function (d) { d.forEach(function (c) { all.push([score(c), c]); }); }); if (!all.length) return;
    all.sort(function (a, b) { return b[0] - a[0] || Math.abs(a[1] - prior) - Math.abs(b[1] - prior); });
    function close(c) { return all.filter(function (a) { return Math.abs(a[1] - c) <= 2000; })[0]; } var near = close(prior) || close(0); best = near && near[0] >= all[0][0] * .8 ? near : all[0];
    if (best[0] < S.length * .6 || (best !== near && all.some(function (a) { return a[0] === best[0] && Math.abs(a[1] - best[1]) > 3000; }))) return;            // no clear answer: keep what is known
    var c = []; D.forEach(function (d) { d.forEach(function (x) { if (Math.abs(x - best[1]) <= 1500) c.push(x); }); }); c.sort(function (a, b) { return a - b; }); sk[ep] = c[c.length >> 1];
  }
  function fuse() {
    var ov = overs(), was = {}, eps, pairs = [], owner = new Map(); eps = {}; local.forEach(function (l) { eps[l.ep] = 1; }); for (var e in eps) measure(ov, +e); for (e in sk) if (!eps[e] && +e < epoch - 20) delete sk[e]; held = false;
    local.forEach(function (l) { if (l === cur) return; l.rec.forEach(function (x) { was[x[0]] = l; }); l.rec = []; l.pt = 0; if (l.cf) { l.call = ''; l.me = false; l.cf = 0; } });
    ov.forEach(function (o) { o.a = o.t; o.z = o.end; }); local.forEach(function (l) { l.at = at(l); });          // from here on everything is on the server's clock
    function give(l, o) { owner.set(o, l); (l.ov || (l.ov = [])).push(o); }
    function inside(x, a, z) { return x >= a - 1000 && x <= z + 1000; }
    var free = function (l) { return l !== cur && !l.ov; }, end = function (l) { return l.at + l.s * 1000; };
    /* 1. one to one, nearest start (and length) first, so two quick calls of one person don't swap */
    ov.forEach(function (o) { local.forEach(function (l) { if (l === cur) return; var f = fits(l, o), dt = Math.abs(o.a - l.at); if (!f || dt > (l.call && o.call ? l.told ? 6000 : 4000 : 2500)) return;
      pairs.push([dt + (f - 1) * 5000 + (l.told || !l.s ? 0 : Math.min(3000, Math.abs(o.z - o.a - l.s * 1000)) / 2), l, o]); }); });
    pairs.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (p) { if (free(p[1]) && !owner.has(p[2])) give(p[1], p[2]); });
    ov.forEach(function (o) { if (owner.has(o)) return;
      /* 2. known from before (the clock was set since then) */
      var l = o.parts.map(function (p) { return was[p.id]; }).find(function (l) { return l && free(l) && fits(l, o); })
      /* 3. more than one over in a line that was one call here, or he came in the middle of a long one */
        || local.find(function (l) { return l !== cur && fits(l, o) && (inside((o.a + o.z) / 2, l.at, end(l)) || (free(l) && inside((l.at + end(l)) / 2, o.a, o.z))); });
      if (l) give(l, o); else if (cur && fits(cur, o) && o.z > cur.at - 2000) { owner.set(o, cur); held = true; } });              // still being said: looked at again when it is over
    /* 4. two lines here for one recorded call: one line */
    ov.forEach(function (o) { var m = owner.get(o); if (!m || m === cur) return; local.forEach(function (l) { if (!free(l) || l.gone || l === m || l.tx !== m.tx || !fits(l, o) || !inside((l.at + end(l)) / 2, o.a, o.z)) return;
      var a = l.at < m.at ? l : m, b = a === l ? m : l, z = Math.max(end(a), end(b)); m.snd = a.snd || b.snd ? (a.snd || []).concat(b.snd || []) : null; m.n += l.n; l.n = 0; l.snd = null; m.t += a.at - m.at; m.at = a.at; m.s = Math.round((z - a.at) / 1000); m.hd = m.hd || l.hd; m.sn = m.sn || l.sn; if (!m.call) m.call = l.call; if (!l.told) m.told = 0; l.gone = true; }); });
    local = local.filter(function (l) { return !l.gone; });
    local.forEach(function (l) { if (!l.ov) return; l.ov.sort(function (a, b) { return a.t - b.t; }); l.ov.forEach(function (o) { put(l, o); }); if (!l.call && l.ov[0].call) { l.call = l.ov[0].call; l.cf = 1; l.me = l.call === who; } if (l.told || !l.s) l.s = len(l.ov[0]); delete l.ov; });
    var next = {}; ov.forEach(function (o) { if (owner.has(o)) return; var id = 'a' + o.parts[0].id, x = only[id], c = o.pt ? CHAN.B : [o.net, o.tg];
      if (!x) { x = row(o.t - skew(epoch), c[0], c[1], o.call, '', ''); x.id = id; x.loc = 0; if (o.call && !x.me) env.heard(o.net, o.tg, o.call, '', o.t - skew(epoch)); }
      x.t = o.t - skew(epoch); x.s = len(o); x.call = o.call; x.me = !!o.call && o.call === who; x.net = c[0]; x.tg = c[1]; x.ch = o.ch === 'L' ? 'LINKED REPEATERS' : str(env.chan(c[0], c[1]), 24); x.rec = []; x.pt = 0; put(x, o); next[id] = x; });
    only = next; rows = local.concat(Object.keys(only).map(function (k) { return only[k]; })).sort(function (a, b) { return b.t - a.t; }); rows.forEach(named); prune();
    function put(l, o) { o.parts.forEach(function (p) { l.rec.push([p.id, p.d, p.t, p.ch, p.call]); }); if (o.pt) l.pt = 1; }
    function len(o) { return Math.max(1, Math.round((o.end - o.t) / 1000)); }
  }

  /* ---- replay ---- */
  var pl = null, plSeq = 0;
  function told(p, why, x) { if (p.fin) try { p.fin(why, x); } catch (e) {} }          // fin: the Recordings window wants to know how its own call ended
  function stop(why, x) { if (!pl) return; var p = pl; pl = null; plSeq++; p.ctl.abort(); if (p.src) { p.src.onended = null; try { p.src.stop(); } catch (e) {} try { p.src.disconnect(); } catch (e) {} } if (why === 'live') env.toast('Replay stopped: a live call'); changed(); told(p, why || 'stop', x); }
  /* id = a row of the call record, or a recording of any day as the Recordings window gives it: { id, t, s, ch, call, name, me, n: 0, rec } */
  function play(id, fin) {
    var ext = id && typeof id === 'object' ? id : null, r = ext || rows.find(function (x) { return x.id === id; }), no = env.block(); stop();
    if (!r || !(ext || canReplay(r))) { env.toast('No sound is kept for that call'); return false; }
    if (no) { env.toast(no); return false; }
    var my = ++plSeq, g = gen, p = pl = { row: r, src: null, t0: 0, len: r.n ? r.n / 8000 : r.rec.reduce(function (s, x) { return s + (+x[1] || 0); }, 0), done: 0, wait: true, ctl: new AbortController(), fin: fin }; changed();
    function bad(e) { if (my === plSeq) { stop('bad', e && e.code); env.toast('Could not play that call. Try again in a minute.'); } }
    Promise.resolve(env.ctx()).then(function (ctx) {
      var parts = r.n ? [function () { var b = ctx.createBuffer(1, r.n, 8000), d = b.getChannelData(0), k = 0; r.snd.forEach(function (c) { for (var i = 0; i < c.length; i++) d[k++] = c[i] / 32768; }); return Promise.resolve(b); }]
        : r.rec.map(function (x) { return function () { return ask('/audio/' + encodeURIComponent(x[0]), g, false, p.ctl.signal).then(function (a) { return ctx.decodeAudioData(a); }); }; });
      function next(i) { if (my !== plSeq) return; if (i >= parts.length) { pl = null; changed(); told(p, 'end'); return; } p.wait = true;
        return parts[i]().then(function (b) { if (my !== plSeq) return; var why = env.block(); if (why) { stop('block', why); env.toast(why); return; }
          var s = p.src = ctx.createBufferSource(); s.buffer = b; s.connect(env.out()); p.t0 = ctx.currentTime; p.ctx = ctx; p.wait = false; if (parts.length === 1) p.len = b.duration;
          s.onended = function () { if (my !== plSeq) return; p.done += b.duration; s.disconnect(); p.src = null; Promise.resolve(next(i + 1)).catch(bad); }; s.start(); if (env.loud()) heard(r); changed(); }); }
      if (my === plSeq) return next(0);
    }).catch(bad);
    return true;
  }
  /* heard: also the row of the same call when the Recordings window plays it (its own recording, or the same caller at the same moment: HOLDEN 1 and 2 patched together) */
  function heard(r) { r.sn = 1; r.rec.forEach(function (a) { rows.forEach(function (x) { if (x.rec.some(function (b) { return b[0] === a[0] || (a[4] && b[4] === a[4] && a[2] < b[2] + b[1] * 1000 && b[2] < a[2] + a[1] * 1000); })) x.sn = 1; }); }); }
  function playing() { return pl ? { id: pl.row.id, row: pl.row, wait: pl.wait, len: Math.max(1, pl.len || 1), at: Math.min(Math.max(1, pl.len || 1), pl.src && pl.ctx ? pl.done + pl.ctx.currentTime - pl.t0 : pl.done) } : null; }
  /* the Replay button: the newest call by somebody else that still has sound. A linked-repeater recording with no caller could be his own voice */
  function last() { return rows.find(function (r) { return !r.tx && canReplay(r) && (r.n || (r.call && !r.me)); }) || null; }

  /* ---- start and sign off ---- */
  function init(e) { env = e; addEventListener('pagehide', guard(save)); ['focus', 'online'].forEach(function (n) { addEventListener(n, guard(back)); });
    setInterval(guard(function () { var now = Date.now(), slept = now - tick > 60e3; tick = now; if (!who) return; try { localStorage.setItem(KEY + '_at', env.up() ? now : 0); } catch (e) {} stepped(); if (slept) pull(); var k = known(); if (prune() || cur || k !== knew) changed(); knew = k; }), 10000); }
  function clear() { gen++; stop(); rows = []; local = []; only = {}; recs = {}; names = {}; cur = null; total = 0; seenAt = okAt = tryAt = 0; archOff = archBusy = held = false; sk = {}; epoch = 1; clr = null; clearTimeout(archT); clearTimeout(saveT); saveT = null; who = ''; }
  /* signed off, or an account that isn't approved: the next person must not see or hear any of it */
  function bye() { clear(); try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '_at'); } catch (e) {} env.forget(); changed(); }
  function hello(call) {
    call = str(call, 16); if (!call) { bye(); return; } if (call === who) { back(); return; }
    if (who) env.forget(); clear(); who = call; var k = null, now = Date.now(); try { k = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (k && k.v === 1 && k.who === call && k.nm) for (var c in k.nm) if (Array.isArray(k.nm[c])) names[str(c, 16)] = { name: str(k.nm[c][0], 30), town: str(k.nm[c][1], 40) };
    if (k && k.v === 1 && k.who === call && Array.isArray(k.rows)) { seenAt = +k.seen || 0; if (Array.isArray(k.clr) && +k.clr[0] > 0) clr = [Math.min(+k.clr[0], now), String(k.clr[1]), Array.isArray(k.clr[2]) ? [+k.clr[2][0] || 0, String(k.clr[2][1]), null] : null]; epoch = (+k.epoch || 0) + 1; for (var e in k.sk || {}) if (typeof k.sk[e] === 'number') sk[+e] = k.sk[e]; var sn = {}; k.rows.forEach(function (x) { if (!x || !(+x.t > now - DAY) || +x.t > now + 6e4) return;
      var rec = (Array.isArray(x.rec) ? x.rec : []).filter(function (y) { return Array.isArray(y) && y[0] && CHAN[y[3]] && +y[2] > 0; }).map(function (y) { var o = { id: String(y[0]), d: +y[1] || 0, t: +y[2], ch: String(y[3]), call: str(y[4], 16) }; recs[o.id] = o; return [o.id, o.d, o.t, o.ch, o.call]; });
      if (x.name || x.town) names[str(x.call, 16)] = { name: str(x.name, 30), town: str(x.town, 40) }; if (x.sn) sn[String(x.id)] = 1; if (x.loc === 0) return;
      var l = row(+x.t, str(x.net, 8), +x.tg || 0, str(x.call, 16), x.name, x.town); l.id = str(x.id, 40) || l.id; l.s = +x.s || 0; l.ch = str(x.ch, 24) || l.ch; l.tx = x.tx ? 1 : 0; l.told = x.told ? 1 : 0; l.hd = x.hd ? 1 : 0; l.sn = x.sn ? 1 : 0; l.rec = rec; l.last = l.t + l.s * 1000; l.ep = +x.ep || epoch;
      if (x.live) { l.last = Math.min(now, +k.at || l.t); l.s = Math.max(1, l.s, Math.round((l.last - l.t) / 1000)); } add(l); });
      fuse(); rows.forEach(function (r) { if (sn[r.id]) r.sn = 1; }); }
    else seenAt = now;                                   // the first time here: nothing is "missed" yet
    changed(); pull();
  }
  function guard(f, d) { return function () { try { var v = f.apply(null, arguments); return v === undefined ? d : v; } catch (e) { try { console.warn('calls:', e && e.message); } catch (x) {} return d; } }; }
  window.DmrCalls = { init: guard(init), hello: guard(hello), bye: guard(bye), talker: guard(talker), pcm: guard(pcm), idle: guard(idle), tx: guard(tx), phone: guard(phone), stop: guard(stop), play: guard(play, false), playing: guard(playing, null), last: guard(last, null), canReplay: guard(canReplay, false),
    missed: guard(missed, []), mine: guard(mine, false), missedCount: guard(missedCount, 0), seen: guard(seen), known: guard(known, 'wait'), pull: guard(pull), rows: function () { return rows; }, shown: guard(shown, true), wipe: guard(wipe), unwipe: guard(unwipe), wiped: guard(wiped, 0), live: function () { return cur; }, on: function (f) { subs.push(f); },
    who: function () { return who; }, read: guard(read), block: guard(function () { return env.block(); }, ''), name: guard(function (c) { return Object.prototype.hasOwnProperty.call(names, c) ? names[c].name : ''; }, ''), chan: guard(function (l) { var c = CHAN[l]; return c && c[1] ? str(env.chan(c[0], c[1]), 24) : ''; }, '') };
})();
