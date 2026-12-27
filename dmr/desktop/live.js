/* Live boxes (12-26, Christian: "monitor live activity all the time, like a true Motorola dashboard"). Who is on the air on channels
   this PC is NOT on, from dmrfeed on the home server: the same feed the Monitor window reads. It only listens. It never sends anything,
   never moves a channel and never touches push-to-talk; index.html asks at() and paints the boxes.
   What the feed can tell: PNWDigital (the network's own page, read every 3 s, by channel NAME) and BrandMeister (only the talkgroups in BM).
   Not in it: TGIF, the private HOLDEN channels, linked nodes, and BC-TRBO (its reader only sees the bridge's own channel). Those boxes say
   "Not watched", never "Quiet". */
(function () {
  'use strict';
  var URL0 = 'https://kj7dts-server.tail34c6a5.ts.net/dmrfeed/stream?token=', LATE = 30e3, STUCK = 600, DEAD = 3600;
  var BM = [31771, 3141, 31411, 91, 913, 92, 95];          // aprs-bmlh.py TALKGROUPS: the server asks BrandMeister for these only
  /* I-5 and I-84 are left out: the server's reader cuts both names to "I".
     PNWDigital's names for its channels, as the feed writes them. Only names that can mean one channel: "BC", "Oregon" and "Parrot 1" can't be told apart from here. */
  var PNW = { 'oregon 1': 3141, 'oregon central': 31411, 'washington 1': 3153, 'washington 2': 103153, 'idaho': 3116, 'montana': 3130, 'cascades 1': 3191, 'bc 1': 3027, 'utah': 3149, 'arrg': 31418, 'pnwr': 31771, 'pnw regional': 31771,
    'pnw 1': 3187, 'pnw 2': 103187, 'local 1': 3181, 'metro 2': 3166, 'inland 2': 465263, 'tac 1': 8951, 'tac 2': 8952, 'tac 3': 8953, 'tac 310': 310, 'tac 311': 311, 'tac 312': 312, 'audio test': 9999 };
  var PNWTG = {}; Object.keys(PNW).forEach(function (n) { PNWTG[PNW[n]] = 1; });
  var env = null, es = null, seq = 0, fails = 0, retry = null, on = false, seen = {}, calls = {}, sayT = null, base = Date.now() - performance.now();      // base: the server's clock, kept by a timer a clock change can't move
  function txt(v, n) { return String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').trim().slice(0, n); }
  function say() { if (!sayT) sayT = setTimeout(function () { sayT = null; try { env.changed(); } catch (e) {} }, 0); }
  function follows(net, tg) { return net === 'pnw' ? !!PNWTG[tg] : net === 'bm' && BM.indexOf(+tg) >= 0; }
  function numOf(net, r) { if (net === 'pnw') return PNW[txt(r.tg, 64).toLowerCase()] || 0; var n = txt(r.tgid || r.tg, 9); return /^\d{1,8}$/.test(n) ? +n : 0; }
  /* when that call was, in ms: a real time if the row has one, else its Pacific clock (the last time it was that o'clock there) */
  var PT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function when(r, now) {
    var e = Number(r.startEpoch); if (e > 1e9 && e < 1e11) return Math.min(now, e * 1000);
    var m = /^(\d{1,2}):(\d{2}):(\d{2})/.exec(txt(r.t, 12)); if (!m) return 0;
    var p = {}; PT.formatToParts(new Date(now)).forEach(function (x) { p[x.type] = +x.value; });
    var a = (p.hour % 24) * 3600 + p.minute * 60 + p.second - (+m[1] * 3600 + +m[2] * 60 + +m[3]); if (a < -120) a += 86400; return now - Math.max(0, a) * 1000;
  }
  function take(net, raw) {
    var d; try { d = JSON.parse(raw); } catch (e) { return; }
    if (!d || typeof d !== 'object') return;
    var now = Date.now(), srv = Number(d.ts), sNow = base + performance.now(), ns = srv > 1e9 && srv < 1e11 ? srv : sNow / 1000, got = {}, newest = 0;
    /* the network is down, or this is the last thing a dead reader said (the server repeats it to every new listener) */
    if (d.online === false || sNow - ns * 1000 > LATE) { seen[net] = 0; say(); return; }
    if (!Array.isArray(d.rows)) return;
    d.rows.forEach(function (r) {
      if (!r || typeof r !== 'object') return; var se = Number(r.startEpoch); if (se > newest && se < 1e11) newest = se;
      var tg = numOf(net, r); if (!tg) return; var live = !!r.now && !(se > 1e9 && ns - se > STUCK), k = net + '-' + tg, c = { now: live, call: txt(r.call, 12).toUpperCase(), name: txt(r.name, 24), t: when(r, sNow) }; if (c.t) c.t += now - sNow;       // dated by the server's clock, then put on this PC's
     
      if (!got[k] || (c.now && !got[k].now) || (c.now === got[k].now && c.t > got[k].t)) got[k] = c;
    });
    /* BrandMeister's reader can look healthy and hear nothing (08-09, 13 hours). Its list includes Worldwide, so an hour without a call is a dead reader. */
    seen[net] = net === 'bm' && ns - newest > DEAD ? 0 : now;
    Object.keys(calls).forEach(function (k) { if (k.indexOf(net + '-') === 0) { if (!got[k]) calls[k].now = false; } });
    Object.keys(got).forEach(function (k) { calls[k] = got[k]; });
    say();
  }
  function stop() { seq++; clearTimeout(retry); retry = null; if (es) { try { es.close(); } catch (e) {} es = null; } }
  function again() { clearTimeout(retry); retry = setTimeout(function () { retry = null; open(); }, Math.min(60e3, 3000 * ++fails)); }
  function open() {
    stop(); if (!on) return; var mine = seq;
    Promise.resolve().then(env.token).then(function (tok) {
      if (mine !== seq || !tok) { if (mine === seq) again(); return; }
      var s = es = new EventSource(URL0 + encodeURIComponent(tok));
      s.onopen = function () { if (es === s) fails = 0; };
      s.addEventListener('hello', function (e) { if (es !== s) return; try { var t = Number(JSON.parse(e.data).ts); if (t > 1e9 && t < 1e11) base = t * 1000 - performance.now(); } catch (x) {} });
      ['pnw', 'bm'].forEach(function (n) { s.addEventListener(n, function (e) { if (es === s) { try { take(n, e.data); } catch (x) {} } }); });
      s.onerror = function () { if (es !== s) return; try { s.close(); } catch (e) {} es = null; say(); again(); };
    }, function () { if (mine === seq) again(); });
  }
  window.DmrLive = {
    init: function (e) { env = e; setInterval(function () { try { if (on) say(); } catch (x) {} }, 10e3); },          // so that a box notices when the feed went quiet
    /* list = the boxes, [{net, tg}]. The feed is only opened while one of them is on it. */
    want: function (list) { var w = list.some(function (c) { return follows(c.net, +c.tg); }); if (w === on) return; on = w; if (on) { fails = 0; open(); } else { stop(); seen = {}; calls = {}; } },
    off: function () { on = false; stop(); seen = {}; calls = {}; },
    /* null = nobody tells this PC about that channel (or not now); else {now, call, name, t}; t 0 = nobody heard yet */
    at: function (net, tg) { if (!on || !follows(net, +tg) || !seen[net] || Date.now() - seen[net] > LATE) return null; return calls[net + '-' + tg] || { now: false, call: '', name: '', t: 0 }; },
    follows: follows
  };
})();
