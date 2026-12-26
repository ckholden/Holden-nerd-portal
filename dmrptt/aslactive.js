/* aslactive.js (hd2.30, 2026-12-25): "Active now" inside Find. The AllStar nodes that are on the air right now.
   READ-ONLY. It never tunes, links or transmits; index.html draws the rows and decides what a tap does.
   The list is AllStarLink's public "keyed nodes" page, read straight by the browser (the page allows that). It is asked only
   when he opens the list or taps "Check again", never by itself, and never twice within GAP, also after a failure.
   The page is read as plain text, never put into ours: what comes out is shown with textContent only. */
(function (root) {
  'use strict';
  var URL = 'https://stats.allstarlink.org/stats/keyed', GAP = 30000, WAIT = 12000, SETTLE = 500;
  var S, NW = /(^|[\s,.(\/-])(or|wa|oregon|washington)\b/i, ENT = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' };
  function reset() { S = { state: '', rows: [], at: 0, asked: 0, shown: 0, note: '' }; }
  reset();

  function plain(h) {      // one table cell -> its words
    return h.replace(/<[^>]*>/g, ' ').replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, function (all, k) {
      if (k[0] !== '#') return ENT.hasOwnProperty(k.toLowerCase()) ? ENT[k.toLowerCase()] : all;
      var n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1); return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    }).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  function ours(n) { return n >= 697840 && n <= 697849 || !!(root.HoldenASL && root.HoldenASL.mine[n]); }
  /* the page -> [{node, call, desc, city}] as asldir.js has them, or null when it is not the page we know */
  function parse(html) {
    var t = String(html), a = t.indexOf('<tbody'), z = t.indexOf('</tbody', a), seen = {}, out = [];
    if (!/Keyed Nodes/i.test(t) || a < 0 || z < 0) return null;
    var trs = t.slice(a, z).split(/<tr[\s>]/i).slice(1);
    trs.forEach(function (tr) {
      var c = tr.split(/<td[^>]*>/i).slice(1).map(plain), n = /^\d{4,7}$/.test(c[0] || '') ? +c[0] : 0, f;
      if (c.length < 6 || n < 2000 || n > 2999999 || seen[n] || ours(n)) return;
      seen[n] = 1; f = /\d{2,3}\.\d+/.exec(c[3]);      // "000.000" and version numbers are no frequency: no radio is claimed for them
      out.push({ node: n, call: c[2] || 'Node ' + n, desc: f && !(+f[0] >= 28) ? '' : c[3], city: c[5] });
    });
    return trs.length && !out.length && !/<a href="\/stats\/\d/.test(t.slice(a, z)) ? null : out;
  }
  /* near = Oregon, Washington and California (the same West Coast as the search), the Northwest first */
  function split(rows) {
    var A = root.HoldenASL, w = rows.filter(function (r) { return A && A.west(r); }), nw = function (r) { return NW.test(r.city); };
    return { near: w.filter(nw).concat(w.filter(function (r) { return !nw(r); })), far: rows.filter(function (r) { return w.indexOf(r) < 0; }) };
  }
  function load(done) {
    var now = Date.now(), left = Math.ceil((S.asked + GAP - now) / 1000), my = S; S.note = '';
    if (S.state === 'load') return;
    if (S.asked && left > 0 && now >= S.asked) { S.shown = now; S.note = 'Just checked. You can check again in ' + left + ' second' + (left === 1 ? '' : 's') + '.'; done(); return; }
    S.asked = now; S.state = 'load'; S.rows = []; done();
    var ctl = root.AbortController ? new root.AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); end(null); }, WAIT);
    function end(rows) { if (S !== my || S.state !== 'load') return; clearTimeout(t); S.state = rows ? 'ok' : 'err'; S.rows = rows || []; S.at = S.shown = Date.now(); done(); }
    fetch(URL, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.text(); }).then(function (h) { end(parse(h)); }).catch(function () { end(null); });
  }
  root.HoldenActive = { parse: parse, split: split, load: load, view: function () { return S; }, _reset: reset,
    settled: function () { return Date.now() - S.shown >= SETTLE; },      // the rows just came up: a tap now was meant for what was there before
    clock: function () { return new Date(S.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } };
})(typeof window !== 'undefined' ? window : globalThis);
