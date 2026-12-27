/* The Recordings window in the PC app (12-26): View > Recordings. The calls the home server keeps, by day and channel or by search, to
   read and to hear. Only for the owner's account; the server decides again by itself, and when it says no the window empties.
   - Everything is asked through calls.js (same address, sign-in, time limit), and only while the window is open and on the screen.
   - The sound goes through Replay in calls.js, so there is only ever one, a live call, talking and a phone call stop it, and it never
     reaches the microphone path. Nothing is kept: no call, no word and no sound goes to the browser's storage.
   - The channels come from the calls themselves, so a new one on the server shows up here without a change.
   - What the server sends is shown as text, never as HTML: anybody can put words into a transcript.
   While it is open Space does not talk (index.html asks recKeys below); the pedal and the talk button do. */
(function () {
  'use strict';
  var OWNER = 'KJ7DTS', TZ = 'America/Los_Angeles', SERVER_NETS = 'ABCHL';          // the server's days are Pacific days; SERVER_NETS = the letters its search can filter by

  /* ---- no page needed for these: dmrptt/test/recordings.test.mjs ---- */
  function str(v, n) { return String(v == null || typeof v === 'object' ? '' : v).replace(/[\x00-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n); }
  function names(v) { return (Array.isArray(v) ? v : []).filter(function (x) { return typeof x === 'string'; }).slice(0, 12).map(function (x) { return str(x, 24); }).filter(Boolean).join(' + '); }
  function ownKey(c) { c = str(c, 12) || '?'; return c === 'P' ? 'H' : c; }          // P = older recordings of the same talkgroup as H
  /* the server's list -> what is drawn, newest first. A row that makes no sense is left out */
  function clean(list) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (o) {
      var id = o && typeof o.id === 'string' ? o.id : '', end = o && (+o.air_ts || +o.ts), s = Math.max(0, +(o && o.dur) || 0); if (!id || !(end > 0) || end > 1e11 || seen['$' + id]) return; seen['$' + id] = 1;
      var nodes = names(o.nodes), side = names(o.side);
      out.push({ id: id, t: Math.round((end - s) * 1000), s: s, raw: str(o.chan, 12), ch: ownKey(o.chan), net: str(o.net, 24), call: str(o.talker, 16), who: str(o.talker, 16) || nodes || 'Unknown', side: side && side !== nodes ? 'from ' + side : '', text: str(o.text, 4000), ans: str(o.answer, 4000) });
    });
    return out.sort(function (a, b) { return b.t - a.t; });
  }
  var keyF = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }), wdF = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }),
    HM = { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }, pcF = new Intl.DateTimeFormat('en-US', HM), hmF = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: TZ }, HM)), mdF = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
  function dayOf(ms) { return keyF.format(ms); }
  function noon(day) { return Date.parse(day + 'T12:00:00Z'); }
  function dayName(day, today) { return day === today ? 'Today' : noon(today) - noon(day) === 864e5 ? 'Yesterday' : wdF.format(noon(day)) + (day.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + day.slice(0, 4)); }
  /* the days to pick from: today always, then the days the server has, newest first */
  function dayList(j, today) { var o = {}; o[today] = 1; ((j && Array.isArray(j.days) && j.days) || []).forEach(function (d) { d = d && d.day; if (/^\d{4}-\d\d-\d\d$/.test(d) && noon(d) > 0) o[d] = 1; }); return Object.keys(o).sort().reverse(); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  /* Pacific, as the days are. Away from home the window says so */
  function clock(t, far) { var y = dayOf(t).slice(0, 4); return (far ? mdF.format(t) + (y === dayOf(Date.now()).slice(0, 4) ? '' : ', ' + y) + ' ' : '') + hmF.format(t); }
  function away() { var t = Date.now(); return pcF.format(t) === hmF.format(t) ? '' : 'Pacific time'; }
  /* the server's search. Linked repeaters are only found when asked for by their letter; a channel it cannot filter by is picked out here */
  function searches(q, ch) {
    var u = '/search?q=' + encodeURIComponent(q); if (!ch) return [u + '&limit=200', u + '&limit=200&net=L'];
    return [filters(ch) ? u + '&limit=200&net=' + ch : u + '&limit=500'];
  }
  function filters(ch) { return ch.length === 1 && SERVER_NETS.indexOf(ch) >= 0; }
  /* the answers as one list. A full one stops somewhere: what the other has from before that is left out, or there would be a hole nobody sees */
  function join(got, what) {
    var full = false, from = 0, l = got.map(function (j, i) { var o = (j && Array.isArray(j.overs) && j.overs) || [], n = +(/limit=(\d+)/.exec(what[i]) || [0, 1e9])[1]; if (o.length >= n) { full = true; from = Math.max(from, o.reduce(function (m, x) { return x && +x.ts > 0 ? Math.min(m, +x.ts) : m; }, 1e11)); } return o; });
    return { full: full, overs: [].concat.apply([], l).filter(function (x) { return !(x && +x.ts < from); }) };
  }
  /* the call said after this one: the list is newest first */
  function after(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i - 1] || null; return null; }
  var pure = { clean: clean, dayOf: dayOf, dayName: dayName, dayList: dayList, mmss: mmss, clock: clock, away: away, searches: searches, join: join, after: after };
  if (typeof module === 'object' && module && module.exports) { module.exports = pure; return; }

  var C = window.DmrCalls, root = document.documentElement; if (!C || !C.read) return;
  var ORDER = ['B', 'A', 'H', 'C', 'L'], DRAW = 100, FRESH = 240e3, STALE = 60e3, LATER = 120e3, DAYS_FRESH = 6e5, GIVE_UP = 30e3;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function set(e, t) { if (e.textContent !== t) e.textContent = t; }

  var css = el('style'); css.textContent = [
    '#recWin{position:absolute;left:6px;right:6px;top:6px;bottom:6px;z-index:20;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--face);border:2px solid;border-color:var(--hi) var(--shadow) var(--shadow) var(--hi);box-shadow:2px 2px 0 rgba(0,0,0,.35);font-size:14px;line-height:1.25}#recWin:focus{outline:none}.night #recWin{color-scheme:dark}.window .body.rec{position:relative}',
    /* the upgraded console: over the boxes and the log, so the toolbar, the display and the right column stay. A low, narrow window needs the display's place
       too. Absolute in its part of the grid: as an ordinary grid item it would push the boxes away */
    '.con2 #recWin{inset:0;grid-column:1/2;grid-row:3/5;box-shadow:none}.con2.consmall #recWin.low{grid-row:2/5}',
    '#recWin .titlebar{height:24px;font-size:14px;-webkit-app-region:no-drag}#recWin .tbtn{width:24px;height:20px;font-size:12px}#recWin button,#recWin select,#recWin input[type=text]{font-size:14px}#recWin button:focus-visible,#recWin select:focus-visible,#recWin input:focus-visible{outline:2px solid var(--hdrfg);outline-offset:1px}#recWin [hidden]{display:none!important}',
    '#recWin .rt{display:flex;flex-wrap:wrap;gap:6px 10px;padding:7px 7px 6px;flex:0 0 auto}#recWin .rt>div{display:flex;gap:3px;min-width:0}#recWin .rt button{min-width:0;width:30px;height:28px;padding:0}#recWin .rt select,#recWin .rt input{height:28px;padding:2px 5px;min-width:0}#recWin .rd{flex:0 0 212px}#recWin .rc{flex:0 1 190px}#recWin .rq{flex:1 1 170px}#recWin .rt .rgo{width:66px}',
    '#recWin .rl{flex:1 1 auto;min-height:0;margin:0 7px;overflow-y:auto;overflow-x:hidden;background:var(--paper)}#recWin .rt[hidden]+.rl{margin:7px}#recWin .rm{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:6px 8px;color:var(--hint)}#recWin .rm button{height:28px}#recWin ul{list-style:none;margin:0;padding:0}',
    '#recWin li{display:grid;grid-template-columns:32px 46px minmax(0,170px) minmax(0,1fr) auto;gap:2px 8px;align-items:center;padding:5px 10px 5px 6px;border-top:1px solid var(--rowline)}#recWin .far li{grid-template-columns:32px 96px minmax(0,150px) minmax(0,1fr) auto}#recWin li:hover{background:var(--rowhover)}#recWin li.on{background:#000080;color:#fff}#recWin li .pl{min-width:0;width:32px;height:28px;padding:0;font-size:13px;line-height:1}#recWin li.on .pl:focus-visible{outline-color:#fff}',
    '#recWin li>span{min-width:0;overflow-wrap:anywhere;unicode-bidi:isolate}#recWin .ch{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#recWin .t,#recWin .len{font-variant-numeric:tabular-nums;white-space:nowrap}#recWin li>.who{font-weight:bold}#recWin .who small{font-size:14px;font-weight:normal;color:var(--hint)}#recWin li.on small{color:#fff}#recWin li p{grid-column:2/-1;margin:0;user-select:text;overflow-wrap:anywhere;unicode-bidi:isolate}#recWin li p.a{color:var(--hint)}#recWin li.on p.a{color:#fff}#recWin .more{margin:8px;height:30px}',
    '#recWin .rf{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:6px 8px;min-height:40px}#recWin .rf .stop{min-width:0;width:62px;height:28px;padding:0}#recWin .rp{flex:1 1 0;min-width:0}#recWin .rp>div:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#recWin .rb{height:6px;margin-top:3px;background:var(--stale-bg);border:1px solid var(--shadow)}#recWin .rb i{display:block;height:100%;width:0;background:var(--green)}#recWin .tm{flex:0 0 auto;font-variant-numeric:tabular-nums}#recWin .rf label{flex:0 0 auto;display:flex;align-items:center;gap:5px;margin:0}#recWin .rf input{margin:0}'
  ].join('\n'); document.head.appendChild(css);

  /* ---- the menu ---- */
  var mi = el('div', 'mi', 'Recordings...'), mon = document.querySelector('.mi[data-a=monitor]'); mi.id = 'miRec'; mi.dataset.a = 'recordings'; mi.style.display = 'none'; mon.parentNode.insertBefore(mi, mon.nextSibling);
  mi.addEventListener('click', open);
  function mine() { return C.who() === OWNER; }
  function look() { mi.style.display = mine() ? '' : 'none'; if (win && !mine()) close(); if (win) paintPlay(); }

  /* ---- the window. Everything it knows goes with it when it closes ---- */
  var win = null, U, day, today, ch, q, days, chans, rows, shown, room, state, okAt, full, seq = 0, ctl = null, dctl = null, daysAt = 0, timer = null, typeT = null, drawn, cur = null, on = false, barT = null, last = null, see = null;
  function button(text, name, f, cls) { var b = el('button', cls || '', text); b.type = 'button'; if (name) { b.setAttribute('aria-label', name); b.title = name; } b.onclick = f; return b; }
  function open() {
    if (!mine()) return; if (win) { win.focus(); return; }
    today = day = dayOf(Date.now()); ch = q = ''; days = [day]; chans = Object.create(null); rows = []; shown = []; drawn = Object.create(null); room = DRAW; state = ''; okAt = daysAt = 0; full = false; U = {};
    win = el('div'); win.id = 'recWin'; win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Recordings'); win.tabIndex = -1;
    var bar = el('div', 'titlebar'), bs = el('span', 'btns'); bar.appendChild(el('span', 'txt', 'Recordings')); bs.appendChild(button('\u2715', 'Close', close, 'tbtn')); bar.appendChild(bs);
    var t = U.tools = el('div', 'rt'), d = el('div', 'rd'), c = el('div', 'rc'), s = el('div', 'rq');
    U.older = button('\u25C0', 'Day before', function () { step(1); }); U.day = el('select'); U.day.setAttribute('aria-label', 'Day'); U.day.onchange = function () { pick(U.day.value); }; U.newer = button('\u25B6', 'Next day', function () { step(-1); });
    [U.older, U.day, U.newer].forEach(function (e) { d.appendChild(e); });
    U.ch = el('select'); U.ch.setAttribute('aria-label', 'Channel'); U.ch.onchange = function () { ch = U.ch.value; room = DRAW; U.list.scrollTop = 0; if (q) load(); else draw(); }; c.appendChild(U.ch);
    U.q = el('input'); U.q.type = 'text'; U.q.maxLength = 64; U.q.placeholder = 'Search all days'; U.q.setAttribute('aria-label', 'Search all days'); U.q.spellcheck = false; U.q.autocomplete = 'off';
    U.q.oninput = function () { clearTimeout(typeT); typeT = setTimeout(find, 450); }; U.q.onkeydown = function (e) { if (e.key === 'Enter' && !e.isComposing) { clearTimeout(typeT); find(); } };
    U.clear = button('Clear', 'Clear the search', function () { U.q.value = ''; find(); U.q.focus(); }, 'rgo'); s.appendChild(U.q); s.appendChild(U.clear); [d, c, s].forEach(function (e) { t.appendChild(e); });
    U.list = el('div', 'rl sunken'); var m = el('div', 'rm'); U.say = el('span'); U.say.setAttribute('role', 'status'); U.again = button('Try again', '', function () { win.focus(); load(); }); m.appendChild(U.say); m.appendChild(U.again); U.ul = el('ul'); U.ul.setAttribute('role', 'list'); U.ul.onkeydown = arrows;
    U.more = button('Show more', '', function () { var n = shown[room]; room += DRAW; draw(); if (n && drawn[n.id]) focusRow(drawn[n.id]); }, 'more'); [m, U.ul, U.more].forEach(function (e) { U.list.appendChild(e); });
    var f = U.foot = el('div', 'rf'), p = el('div', 'rp'), l = el('label'), k = el('input'); U.stop = button('Stop', '', function () { var x = cur; C.stop(); if (x && drawn[x.r.id]) focusRow(drawn[x.r.id]); else win.focus(); }, 'stop'); U.what = el('div'); U.note = el('div'); U.note.setAttribute('role', 'status'); U.bar = el('div', 'rb'); U.fill = el('i'); U.bar.appendChild(U.fill); U.bar.setAttribute('aria-hidden', 'true'); U.time = el('span', 'tm'); U.time.setAttribute('aria-hidden', 'true');
    [U.what, U.note, U.bar].forEach(function (e) { p.appendChild(e); }); k.type = 'checkbox'; k.checked = on; k.onchange = function () { on = k.checked; }; l.appendChild(k); l.appendChild(document.createTextNode('Play the next ones too')); [U.stop, p, U.time, l].forEach(function (e) { f.appendChild(e); });
    [bar, t, U.list, f].forEach(function (e) { win.appendChild(e); }); var body = document.querySelector('.window .body'); body.classList.add('rec'); body.appendChild(win); place(); if (covered() && window.DmrPanel && DmrPanel.isOpen()) DmrPanel.toggle(); if (covered()) { close(); return; }
    see = new MutationObserver(clash); see.observe(body, { attributes: true, attributeFilter: ['class'] }); win.focus(); dispatchEvent(new Event('recwin')); load();
  }
  function close(e) {      // it lies over the talk boxes: the second half of a double click must not land on them. Not when the Patch board takes its place (patchwin.js presses the X, not he)
    if (!win) return; if (!(e && e.type === 'click' && !e.isTrusted) && window.HoldenGriz && HoldenGriz.page) HoldenGriz.page.shield(); var w = win; if (cur) C.stop(); cur = null; halt(); if (dctl) dctl.abort(); dctl = null; clearTimeout(typeT); clearInterval(barT); barT = null; win = null; w.remove(); document.querySelector('.window .body').classList.remove('rec'); U = last = null; if (see) see.disconnect(); see = null; rows = shown = days = []; drawn = chans = {}; q = ''; dispatchEvent(new Event('recwin'));
  }
  /* the classic console: over all of it except the box with the talk button */
  function place() {
    if (!win) return; var z = parseFloat(root.style.getPropertyValue('--z')) || 1; win.classList.toggle('low', innerHeight / z < 560); if (root.classList.contains('con2')) return;
    win.style.bottom = Math.max(6, (win.parentNode.getBoundingClientRect().bottom - document.getElementById('ptt').closest('fieldset').getBoundingClientRect().top) / z + 6) + 'px';
  }
  addEventListener('resize', function () { place(); setTimeout(clash, 0); });          // after the others have found their place too
  /* the phone inside this window (phonepanel.js) lies over it in a small window. The one he opened last stays: a phone that opens closes this, this one puts the phone away (a call goes on), but never a phone that rings */
  function covered() { var p = document.getElementById('phonePanel'); if (!win || !p || !win.parentNode.classList.contains('phone')) return false; var a = win.getBoundingClientRect(), b = p.getBoundingClientRect(); return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }
  function clash() { if (covered()) close(); }
  /* the keys that must not talk now: all but the pedal's (F24, any F key, Ctrl), and Ctrl too while words in here are marked (Ctrl + C) */
  window.recKeys = function (code) { if (!win) return false; if (/^F\d+$/.test(code)) return false; if (!/^Control/.test(code)) return true; var s = getSelection(); return !!String(s).trim() && win.contains(s.anchorNode); };
  document.addEventListener('keydown', function (e) {
    if (!win || e.key !== 'Escape' || e.isComposing) return; var g = document.getElementById('griz');
    if ((g && !g.hidden) || document.querySelector('#gzask,.scrim.on,.menubar .m.open,.tilemenu,#corbPop')) return;          // Escape is for what lies on top of this window
    close(); }, true);
  /* Find and the messages lie behind this window: whoever goes there wants to see them */
  document.addEventListener('focusin', function (e) {
    if (!win) return; if (win.contains(e.target)) { last = e.target; return; } if (!/^(chatin|tgsearch)$/.test(e.target.id)) return;
    if (e.relatedTarget && e.relatedTarget.closest('#askScrim')) (last && last.isConnected ? last : win).focus({ preventScroll: true });          // not he: a question that closes always goes to the messages
    else close(); });

  /* ---- asking ---- */
  function halt() { seq++; if (ctl) ctl.abort(); ctl = null; clearTimeout(timer); timer = null; }
  function view() { return (q ? 'q' + q : 'd' + day) + '|' + ch; }
  function step(n) { var d = days[days.indexOf(day) + n]; if (!d) return; pick(d); if (document.activeElement === document.body || document.activeElement.disabled) U.day.focus(); }
  function pick(d) { day = d; q = U.q.value = ''; clearTimeout(typeT); load(); }
  function find() { if (!win) return; var v = U.q.value.trim(); if (v === q) return; q = v; load(); }
  /* quiet: the same list again. What is on the screen stays until the answer is there */
  function load(quiet) {
    halt(); if (!win || state === 'no' || document.hidden) return; var now = dayOf(Date.now()); if (now !== today) { if (day === today) { day = now; quiet = false; } today = now; days = dayList({ days: days.map(function (d) { return { day: d }; }) }, today); daysAt = 0; }
    if (!quiet) { rows = []; room = DRAW; full = false; state = q.length === 1 ? 'short' : 'load'; U.list.scrollTop = 0; } draw(); askDays(); if (state === 'short') return;
    var my = seq, c = ctl = new AbortController(), what = q ? searches(q, ch) : ['/overs?day=' + day], t = setTimeout(function () { done(new Error('time')); }, GIVE_UP), over = false;
    function done(err, got) {
      if (over) return; over = true; clearTimeout(t); if (my !== seq || !win) return; ctl = null; if (err) c.abort();
      if (err && refused(err)) return;
      if (err) state = 'down'; else { var all = join(got, what); rows = clean(all.overs); full = all.full; state = 'ok'; okAt = Date.now();
        rows.forEach(function (r) { if (!chans[r.ch] || (r.net && !chans[r.ch].net)) chans[r.ch] = { net: r.net, name: C.chan(r.ch) || r.net || 'Channel ' + r.ch }; }); }
      draw(); if (cur && cur.v === view()) cur.list = shown; again(err ? LATER : FRESH);
    }
    Promise.all(what.map(function (u, i) { return C.read(u, c.signal).catch(function (e) { if (i && e && e.code === 400) return null; throw e; }); })).then(function (l) { done(null, l); }, function (e) { done(e || new Error('?')); });
  }
  function again(ms) { clearTimeout(timer); timer = null; if (win && !document.hidden && !q && day === today) timer = setTimeout(function () { load(rows.length > 0 || state === 'ok'); }, ms); }          // only today's list changes
  function askDays() {
    if (dctl || Date.now() - daysAt < DAYS_FRESH) return; var c = dctl = new AbortController(), t = setTimeout(function () { c.abort(); if (dctl === c) dctl = null; }, GIVE_UP);
    C.read('/days', c.signal).then(function (j) { if (dctl !== c) return; daysAt = Date.now(); days = dayList(j, today); if (days.indexOf(day) < 0) days = dayList({ days: days.concat(day).map(function (d) { return { day: d }; }) }, today); draw(); }, function (e) { if (dctl === c) refused(e); }).then(function () { clearTimeout(t); if (dctl === c) dctl = null; });
  }
  function refused(e) { if (!win || !e || (e.code !== 401 && e.code !== 403)) return false; if (cur) C.stop(); halt(); if (dctl) dctl.abort(); dctl = null; rows = []; chans = Object.create(null); days = [today]; q = U.q.value = ''; state = 'no'; draw(); win.focus(); return true; }
  document.addEventListener('visibilitychange', function () { if (!win) return; if (document.hidden) { clearTimeout(timer); timer = null; return; } if (ctl) return; if (state === 'load' || state === 'down' || (state === 'ok' && !q && day === today && Date.now() - okAt >= STALE)) load(state === 'ok'); else again(FRESH); });

  /* ---- drawing. A row is kept and only changed where it differs: a button under the mouse or with the focus must not be replaced ---- */
  function options(s, list, v) { var k = JSON.stringify(list); if (s.dataset.k !== k) { s.dataset.k = k; s.textContent = ''; list.forEach(function (o) { var e = el('option', '', o[1]); e.value = o[0]; s.appendChild(e); }); } if (s.value !== v) s.value = v; }
  function chanName(k) { return chans[k] ? chans[k].name : C.chan(k) || 'Channel ' + k; }
  function words() {
    var n = shown.length, here = ch ? ' on ' + chanName(ch) : '', pt = away(), part = full && ch && !filters(ch) ? ' Only the newest 500 matches were searched.' : ''; if (pt && n) here += ', ' + pt;
    if (state === 'no') return 'This account may not hear the recordings.'; if (state === 'load') return q ? 'Searching\u2026' : 'Loading\u2026'; if (state === 'short') return 'Type at least 2 letters.';
    if (state === 'down') return rows.length ? 'The recordings cannot be reached. This list is from ' + clock(okAt) + (pt && ' ' + pt) + '.' : 'The recordings cannot be reached.';
    if (q) return n ? (full && !part ? 'The newest ' + n + ' found' : n + ' found') + here + (part && '.' + part) : 'Nothing found for \u201C' + q + '\u201D' + here + '.' + part;
    return n ? n + (n === 1 ? ' call' : ' calls') + here : day === today ? 'No calls yet today' + here + '.' : 'No calls on this day' + here + '.';
  }
  function draw() {
    if (!win) return; var no = state === 'no'; U.tools.hidden = U.foot.hidden = no; U.again.hidden = state !== 'down'; U.clear.hidden = !U.q.value;
    options(U.day, days.map(function (d) { return [d, dayName(d, today)]; }), day); var i = days.indexOf(day); U.older.disabled = i < 0 || i >= days.length - 1; U.newer.disabled = i <= 0;
    var keys = Object.keys(chans); if (ch && keys.indexOf(ch) < 0) keys.push(ch); options(U.ch, [['', 'All channels']].concat(keys.map(function (k) { return [k, chanName(k)]; }).sort(function (a, b) { var x = ORDER.indexOf(a[0]), y = ORDER.indexOf(b[0]); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y) || (a[1] < b[1] ? -1 : 1); })), ch);
    shown = ch ? rows.filter(function (r) { return r.ch === ch; }) : rows; set(U.say, words()); U.ul.className = q ? 'far' : ''; var list = shown.slice(0, room), keep = Object.create(null);
    list.forEach(function (r) { keep[r.id] = 1; }); for (var id in drawn) if (!keep[id]) { if (drawn[id].contains(document.activeElement)) win.focus(); drawn[id].remove(); delete drawn[id]; }
    list.forEach(function (r, n) { var li = drawn[r.id] || (drawn[r.id] = row()); paint(li, r); if (U.ul.children[n] !== li) U.ul.insertBefore(li, U.ul.children[n] || null); });
    U.ul.hidden = !list.length; U.more.hidden = shown.length <= room; if (!U.ul.querySelector('.pl[tabindex="0"]') && list.length) U.ul.querySelector('.pl').tabIndex = 0; paintPlay();
  }
  function row() {
    var li = el('li'), b = button('\u25B6', '', null, 'pl'); b.tabIndex = -1; li.appendChild(b); ['t', 'ch', 'who', 'len'].forEach(function (c) { li.appendChild(el('span', c)); });
    b.onkeydown = function (e) { if (e.repeat && e.key === 'Enter') e.preventDefault(); };
    li.onclick = function (e) { var s = String(getSelection()); if (s && e.target !== b) return; focusRow(li); if (cur && cur.r.id === li.r.id) C.stop(); else play(li.r, shown, view()); };      // the whole row is the button; words he marks to copy are not a click
    return li;
  }
  function paint(li, r) {
    var k = JSON.stringify([r, chanName(r.ch), !!q]); if (li.k === k) { li.r = r; return; } li.k = k; li.r = r; var c = li.children, w = c[3]; set(c[1], clock(r.t, !!q)); set(c[2], chanName(r.ch)); c[2].title = chanName(r.ch); set(c[4], mmss(Math.max(1, r.s)));
    var nm = r.call && C.name(r.call); w.textContent = r.who + (nm ? ' ' + nm : ''); if (r.side) { w.appendChild(document.createTextNode(' ')); w.appendChild(el('small', '', r.side)); }
    while (li.children.length > 5) li.lastChild.remove(); if (r.text) li.appendChild(el('p', '', r.text)); if (r.ans) li.appendChild(el('p', 'a', 'Radio: ' + r.ans)); li.name = [clock(r.t, !!q), chanName(r.ch), r.who + (nm ? ' ' + nm : ''), mmss(Math.max(1, r.s))].join(', '); li.on = null;
  }
  function focusRow(li) { var b = li.firstChild, o = U.ul.querySelector('.pl[tabindex="0"]'); if (o) o.tabIndex = -1; b.tabIndex = 0; b.focus({ preventScroll: true }); li.scrollIntoView({ block: 'nearest' }); }
  function arrows(e) { if (!win) return; var li = e.target.closest('li'), l = U.ul.children, i = [].indexOf.call(l, li), n = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: l.length - 1 }[e.key]; if (i < 0 || n === undefined || e.ctrlKey || e.altKey || e.metaKey) return; e.preventDefault(); if (l[n]) focusRow(l[n]); }

  /* ---- playing. calls.js does it; cur = the one that plays from here, with the list it came from (he may look at another day meanwhile) ---- */
  function play(r, list, v) {
    note(''); var no = C.block(); if (no) { note(no + '.'); return; }
    var me = { r: r, list: list, v: v }; if (!C.play({ id: 'rec-' + r.id, t: r.t, s: r.s, ch: chanName(r.ch), call: r.who, name: r.call ? C.name(r.call) : '', me: false, n: 0, rec: [[r.id, r.s, r.t, r.raw, r.call]] }, function (why, x) { ended(me, why, x); })) { note('That call could not be played.'); return; }
    cur = me; paintPlay();
  }
  function ended(me, why, x) {
    if (cur !== me) return; cur = null; if (!win || ((why === 'bad') && refused({ code: x }))) return;
    if (why === 'end' && on) { var n = after(me.list, me.r.id); if (document.hidden) note('Stopped after a call: the app was not on the screen.'); else if (n) { play(n, me.list, me.v); return; } }
    if (why !== 'end' && why !== 'stop') note({ live: 'Stopped: a live call.', talk: 'Stopped: you are talking.', phone: 'Stopped: a phone call.', bad: 'That call could not be played.' }[why] || str(x, 80) + '.'); paintPlay();
  }
  function note(t) { if (U) set(U.note, t); }
  function paintPlay() {
    if (!win) return; var p = cur && C.playing(), id = p ? cur.r.id : ''; if (p && !barT) barT = setInterval(paintPlay, 250); else if (!p && barT) { clearInterval(barT); barT = null; }
    for (var k in drawn) { var li = drawn[k], o = k === id; if (li.on !== o) { li.on = o; li.className = o ? 'on' : ''; var b = li.firstChild; set(b, o ? '\u25A0' : '\u25B6'); b.setAttribute('aria-label', (o ? 'Stop, ' : 'Play, ') + li.name); b.title = o ? 'Stop' : 'Play'; } }
    U.stop.hidden = U.what.hidden = U.bar.hidden = U.time.hidden = !p; U.note.hidden = !!p; if (!p) return;
    set(U.what, [clock(cur.r.t, dayOf(cur.r.t) !== today), chanName(cur.r.ch), cur.r.who].join(', ')); U.fill.style.width = Math.min(100, p.at / p.len * 100) + '%'; set(U.time, p.wait ? 'Loading\u2026' : mmss(Math.floor(p.at)) + ' of ' + mmss(p.len));
  }
  C.on(look); look();
})();
