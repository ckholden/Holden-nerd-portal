/* asldir.js (hd2.24, 2026-12-23): AllStar node search + "linked to" for the HoldenDMR phone app and the PC app.
   READ-ONLY. It never tunes, links or transmits; the page passes in what a tap does.
   Search: asldir.txt beside this file (built by test/build_asldir.py from the public AllStarLink node list), loaded the
           first time someone searches. No node server is asked.
   Links:  the public AllStarLink stats API, straight from the browser (it allows that; 30 requests a minute per IP), so
           no gateway change is needed. At most MAX_REQ requests per look and MAX_MIN a minute (the server's own repeater
           alerts use the same API from the same address), answers kept KEEP_MS.
   Everything from outside goes in with textContent only. */
(function (root) {
  'use strict';
  var API = 'https://stats.allstarlink.org/api/stats/';
  var JOIN = 697846, MINE = { 697840: 1, 697841: 1, 697846: 1 };       // our own nodes: never listed, never followed. 697846 = the link node (grizlink.js), 697840 = the app's node
  var MAX_REQ = 6, MAX_MIN = 12, SETTLE_MS = 1500, MAX_FOLLOW = 10, KEEP_MS = 45000, STALE_S = 900, MAX_ROWS = 25;
  var PNW = /\b(oregon|or|washington|wa|idaho|id)\b/i;
  /* West Coast = Oregon, Washington, California. The city field is free text, so this goes by the words in it. VK (Western
     Australia writes WA too), VE/VA/VO/VY (Canada, "CA") and "Washington, DC / IL" are not the West Coast. */
  var WEST = /\b(oregon|california|calif|seattle|spokane|tacoma|los angeles|san diego|san francisco|sacramento)\b|\bwashington\b(?!\W+(d\W?c|il|pa|nc|ga|in|mo|ia|ks|la|nj|ut|va|ct|mi|tx|ny)\b)|(^|[\s,.(\/-])(or|wa|ca)\b/i;
  var AWAY = /\b(australia|canada|quebec|alberta|manitoba|british columbia|bc|on|qc|ab|mb|sk|nb)\b/i;
  function west(r) { return WEST.test(r.city) && !AWAY.test(r.city) && !/^V[KEAOY]\d/i.test(r.call); }
  var list = null, loading = null, cache = {}, spent = [];

  function parse(text) {
    return String(text).split('\n').map(function (l) {
      var p = l.split('|'); if (p.length !== 4 || !/^\d{4,7}$/.test(p[0])) return null;
      return { node: +p[0], call: p[1].trim(), desc: p[2].trim(), city: p[3].trim(), hay: (p[1] + ' ' + p[2] + ' ' + p[3]).toLowerCase() };
    }).filter(Boolean);
  }
  function load(url) {
    if (list) return Promise.resolve(list);
    if (!loading) loading = fetch(url).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.text(); })
      .then(function (t) { list = parse(t); if (!list.length) { list = null; throw new Error('empty'); } return list; })
      .catch(function (e) { loading = null; throw e; });
    return loading;
  }
  /* A search needs a letter or a decimal point; bare digits stay with the page's own "Connect to node" row. */
  function wants(q) { q = String(q || '').trim(); return q.length >= 3 && /[a-z.]/i.test(q); }
  function find(rows, q, westOnly) {
    var away = 0, words = String(q || '').toLowerCase().trim().split(/[\s,]+/).filter(Boolean), out = [];
    if (!words.length) return { rows: [], total: 0, away: 0 };
    rows.forEach(function (r) {
      if (!words.every(function (w) { return r.hay.indexOf(w) >= 0; })) return;
      if (westOnly && !west(r)) { away++; return; }
      var s = 0;
      if (r.call.toLowerCase() === words[0]) s += 4;
      if (west(r)) s += 3;
      if (PNW.test(r.city)) s += 2;
      if (/\d{2,3}\.\d/.test(r.desc)) s += 1;
      out.push({ s: s, r: r });
    });
    out.sort(function (a, b) { return b.s - a.s || a.r.node - b.r.node; });
    return { rows: out.slice(0, MAX_ROWS).map(function (x) { return x.r; }), total: out.length, away: away };
  }
  function label(r) { return [r.call, r.desc, r.city].filter(Boolean).join(' · ') + ' · ' + r.node; }

  /* ---- links ---- */
  function one(node) {
    var c = cache[node]; if (c && Date.now() - c.at < KEEP_MS) return c.p;
    var at = Date.now(); spent = spent.filter(function (x) { return at - x < 60000; });
    if (spent.length >= MAX_MIN) return Promise.reject(new Error('budget'));
    spent.push(at);
    var ctl = root.AbortController ? new root.AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, 10000);
    var p = fetch(API + node, ctl ? { signal: ctl.signal } : {}).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) { clearTimeout(t); return shape(d, Date.now() / 1000); }, function (e) { clearTimeout(t); delete cache[node]; throw e; });
    cache[node] = { at: Date.now(), p: p }; return p;
  }
  /* The API's `nodes` puts a mode letter on each link: T = two-way. Anything else (R = that node is only being listened to,
     C = still connecting) does NOT carry our voice, so two=false: it is never followed and never claimed.
     -> {ok, links:[{node, call, freq, city, two}]}. ok=false: this node publishes nothing, or nothing recent. */
  function shape(d, nowS) {
    var D = d && d.stats && d.stats.data, t = D ? Number(D.time) : 0;
    if (!D || !t || nowS - t > STALE_S) return { ok: false, links: [] };
    var by = {};
    (Array.isArray(D.linkedNodes) ? D.linkedNodes : []).forEach(function (x) {
      var n = Number(x && x.name); if (!(n > 0)) return;
      by[n] = { node: n, call: String(x.callsign || '').replace(/^_$/, ''), freq: String(x.node_frequency || '').trim(),
                city: String((x.server && x.server.Location) || '').trim(), two: false };
    });
    /* nodes it is linked to that the directory has no record for (private or non-AllStar): still count them */
    String(D.nodes || '').split(',').forEach(function (s) { var m = /^([A-Z]?)(\d{3,7})$/.exec(s.trim()); if (!m) return;
      if (!by[m[2]]) by[m[2]] = { node: +m[2], call: '', freq: '', city: '', two: false };
      by[m[2]].two = !m[1] || m[1] === 'T'; if (m[1] === 'R') by[m[2]].rx = true; });   // rx: this node only listens on that link
    return { ok: true, links: Object.keys(by).map(function (k) { return by[k]; }) };
  }
  /* Everything reachable from node: follow each link in turn, up to MAX_REQ requests. partial = there may be more.
     mine = a link to one of our own nodes was left out (hd2.26: nearme.js must not read the answer as complete).
     own = which of our nodes: {node: true = two-way} (grizlink.js needs to know whose it is). join = our link node is in there, two-way: it may carry a voice further. */
  function reach(node, gone) {      // gone(): true = nobody wants this answer any more, stop asking
    node = Number(node); var seen = {}, ears = {}, out = [], queue = [], used = 1, partial = false, mine = false, own = {}; seen[node] = 1;
    function take(r) { r.links.forEach(function (l) { if (MINE[l.node]) { mine = true; own[l.node] = own[l.node] || l.two; } if (seen[l.node] || MINE[l.node]) return; if (!l.two) { if (!ears[l.node]) ears[l.node] = l; return; } seen[l.node] = 1; out.push(l); queue.push(l); }); }
    return one(node).then(function (r) {
      if (!r.ok) return { ok: false, links: [], ears: [], partial: true };
      take(r);
      function next() {
        if (!queue.length) return Promise.resolve();
        if ((gone && gone()) || used >= MAX_REQ || out.length > MAX_FOLLOW) { partial = true; return Promise.resolve(); }
        var l = queue.shift(); used++;
        return one(l.node).then(function (x) { if (x.ok) take(x); else partial = true; }, function () { partial = true; }).then(next);
      }
      return next().then(function () {
        return { ok: true, links: out, partial: partial, mine: mine, own: own, join: !!own[JOIN], ears: Object.keys(ears).filter(function (k) { return !seen[k]; }).map(function (k) { return ears[k]; }) }; });
    });
  }
  function short(l) {
    var city = l.city.split(',')[0].trim(), st = PNW.test(l.city) ? '' : l.city.replace(/^[^,]*,?\s*/, '');
    var f = l.freq.split('/')[0].trim();
    return [f ? '' : l.call, city || (l.call && f ? l.call : l.call ? '' : 'node ' + l.node), st, f].filter(Boolean).join(' ') || 'node ' + l.node;
  }
  function names(links) {
    var a = links.slice().sort(function (x, y) { return (y.freq ? 1 : 0) - (x.freq ? 1 : 0); }), more = a.length - 6;
    return a.slice(0, 6).map(short).join(', ') + (more > 0 ? ' and ' + more + ' more' : '');
  }
  /* held = what his own node, or the link node (own), links to this one (grizlink.js knows, nobody else): {names, many, sure, own} or null. Those links are left out of
     r on purpose, so without these words the line would be wrong exactly while his node joins repeaters. */
  function lead(h) { return !h ? '' : h.sure ? 'Talking also goes out on ' + h.names + ' and everything linked to ' + (h.many ? 'them' : 'it') + ', through your ' + (h.own ? 'link' : 'own') + ' node. ' : 'Your ' + (h.own ? 'link' : 'own') + ' node may be linking ' + h.names + ' here, so talking may go out there too. '; }
  /* The one sentence the page shows, most important words first (a phone shows two lines until it is tapped). links with a frequency are repeaters: he goes out on their RF. */
  function sentence(r, held) { return held ? lead(held) + rest(r) : plain(r); }
  function rest(r) {      // the same, after the words about his own node
    if (!r || !r.ok || !r.links.length) return plain(r, true).replace('Not linked to anything else right now.', 'Nothing else is linked to this node.').replace(/^No two-way/, 'No other two-way');
    return plain(r, true).replace('Talking also goes out on:', 'Also on:');
  }
  function plain(r, held) {
    if (!r || !r.ok) return "This node doesn't publish its links, so what else it reaches is unknown.";
    var ears = (r.ears || []).length ? ' Listening only, your voice does not go there: ' + names(r.ears) + '.' : '';
    var join = r.join && !held ? 'Our own link node is on there' + (r.links.length ? ' too' : '') + ', so talking may go out on more repeaters.' : '';
    if (!r.links.length) return join ? join + ears : (r.partial ? 'No two-way links seen, but the check was incomplete.' : ears ? 'No two-way links.' : 'Not linked to anything else right now.') + ears;
    return 'Talking also goes out on: ' + names(r.links) + (r.partial ? ' (maybe others)' : '') + '.' + (join && ' ' + join) + ears;
  }

  /* ---- shared drawing. opt: {url, row(r) -> element, cls, head} ---- */
  var askT = null, askN = 0;
  function searchInto(host, q, opt) {
    var box = document.createElement('div'), my = ++askN; box.id = 'asldirbox'; host.appendChild(box);
    function note(t) { var e = document.createElement('div'); e.className = opt.cls; if (opt.css) e.style.cssText = opt.css; e.textContent = t; box.appendChild(e); }
    note('Searching the AllStar node list…'); clearTimeout(askT);
    function draw(westOnly) {
      load(opt.url).then(function (rows) {
        if (my !== askN || !box.isConnected) return;
        var f = find(rows, q, westOnly), skip = opt.skip || {}; box.textContent = '';
        var got = f.rows.filter(function (r) { return !skip[r.node] && !MINE[r.node]; });
        function more() { if (!f.away) return; var b = document.createElement('button'); b.type = 'button'; b.className = 'b'; b.style.margin = '6px 8px';
          b.textContent = 'Show ' + f.away + ' outside the West Coast'; b.onclick = function () { draw(false); }; box.appendChild(b); }
        if (!got.length) { note(f.total ? 'Nothing more in the ' + (westOnly ? 'West Coast' : 'AllStar') + ' node list.' : westOnly && f.away ? 'No West Coast match.' : 'No AllStar repeater or hub matches. Try a callsign, a city or a frequency, or type the node number.'); more(); return; }
        note((westOnly ? 'West Coast AllStar nodes' : 'AllStar node list') + (f.total > f.rows.length ? ': first ' + f.rows.length + ' of ' + f.total + ', add a word to narrow it' : ''));
        got.forEach(function (r) { box.appendChild(opt.row(r, label(r))); });
        more(); note(opt.end || 'A listing is not a sign the node is on the air. Connecting does not transmit.');
      }).catch(function () { if (my === askN && box.isConnected) { box.textContent = ''; note('The AllStar node list would not load. Node numbers still work.'); } });
    }
    askT = setTimeout(function () { draw(true); }, 250);
  }
  /* watch(el, node): show the links line for node and refresh it each minute while the page is visible. node 0 = hide.
     The text is only written when it changes, so a screen reader is not told the same thing every minute. */
  var wNode = 0, wT = null, wEl = null, wR;      // wR = the last answer about wNode: undefined = none yet, null = it could not be read
  function put(t) { if (wEl && wEl.textContent !== t) wEl.textContent = t; if (wEl) wEl.hidden = !t; }
  function tick() {
    clearTimeout(wT); if (!wNode) return; var n = wNode;
    wT = setTimeout(tick, 60000);
    if (document.hidden) return;
    reach(n, function () { return n !== wNode; }).then(function (r) { if (n === wNode) { wR = r; say(n); } }, function () { if (n === wNode) { wR = null; say(n); } });
  }
  function say(n) {
    var G = root.HoldenGriz, r = wR;
    (G && G.held ? G.held(n, !!(r && r.join)) : Promise.resolve(null)).catch(function () { return null; }).then(function (h) { if (n === wNode && r === wR) put(r ? sentence(r, h) : lead(h) + "Couldn't check what this node is linked to."); });
  }
  function again() { if (wNode && wR !== undefined) say(wNode); }      // his own node's links changed: the same answer in new words, nothing is asked
  function watch(el, node) {
    node = Number(node) || 0; wEl = el; if (node === wNode) return;
    wNode = node; wR = undefined; clearTimeout(wT); put(node ? 'Checking what this node is linked to…' : ''); if (node) wT = setTimeout(tick, SETTLE_MS);   // stepping through favourites asks nothing until he stops
  }
  if (root.document) root.document.addEventListener('visibilitychange', function () { if (!root.document.hidden && wNode) tick(); });

  root.HoldenASL = { wants: wants, load: load, mine: MINE, find: find, west: west, parse: parse, label: label, shape: shape, reach: reach, sentence: sentence,
    searchInto: searchInto, watch: watch, again: again, forget: function (node) { delete cache[node]; }, _reset: function () { cache = {}; spent = []; list = null; loading = null; } };
})(typeof window !== 'undefined' ? window : globalThis);
