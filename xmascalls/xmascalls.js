/* holdenportal.com/xmascalls: calls to the holiday phone line (the elf, Santa, the Grinch). Owner only.
   Server: xmascalls-api on the home server (Funnel path /xmascallsapi), wire contract v1. It verifies the Firebase ID
   token SERVER-SIDE and lets in only the owner. Nothing in this file is access control: OWNER below only picks what
   the page shows; a non-owner would get 401 from the server anyway.

   Rules this file keeps (do not loosen):
   - The token travels only in the Authorization header (copied from svr/holden/recordings.js token()/api()). It is
     never put in a URL. Audio is fetched with that header, then played from a blob URL with a FIXED type
     ('audio/wav'), never <audio src="https://...">.
   - Every server value (labels, notes, names, wishes) is untrusted text and goes through textContent. No innerHTML.
   - This repo is public: no names, numbers or real file names in here. They exist only at runtime, from the API.
   - The full caller number arrives only in the owner-only caller_number field (Christian asked for it, 2026-12-12).
     It is shown only if it passes NUM_RE (strict US E.164, ASCII digits) and agrees with caller_last4; otherwise the
     page falls back to the last 4 digits, then "No caller ID". A tel: link is built only from a number that passed.
   - A name heard in a call is only ever a SUGGESTION. It is saved only when the owner taps Use (POST .../accept).
   - Recordings are never transcribed. The Christmas list wishes are the only text from a call.
   The pure helpers (P) are also loaded by node tests (module.exports). */
(function(){
'use strict';
/* ---------- pure helpers (no DOM) */
const P = (function(){
  const ID_RE = /^[0-9a-f]{16}$/, LIST_ID_RE = /^[0-9a-f]{12}$/, L4_RE = /^\d{4}$/;
  const NUM_RE = /^\+1([2-9][0-9]{2})([2-9][0-9]{2})([0-9]{4})$/, TEL_RE = /^tel:\+1[2-9][0-9]{2}[2-9][0-9]{6}$/;
  const PAC_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
  const LINES = ['elf', 'santa', 'grinch'];
  const FROM_MAX = 40, NOTES_MAX = 2000;
  function cpLen(s){ return Array.from(String(s)).length; }
  function hasCtl(s, allowNlTab){
    for(const ch of String(s)){
      const c = ch.codePointAt(0);
      if(c === 0x7f) return true;
      if(c < 0x20 && !(allowNlTab && (c === 10 || c === 9))) return true;
    }
    return false;
  }
  /* The server's From rule: trim, collapse whitespace, 1-40 chars, no control chars. '' = clear the call's label. */
  function normFrom(s){
    if(s === null || s === undefined) return {ok: true, value: ''};
    const v = String(s).split(/\s+/).filter(Boolean).join(' ');
    if(hasCtl(v, false)) return {ok: false, error: 'The name has a character that cannot be saved.'};
    if(cpLen(v) > FROM_MAX) return {ok: false, error: 'Keep the name to ' + FROM_MAX + ' characters or fewer.'};
    return {ok: true, value: v};
  }
  /* Notes: CRLF (and a lone CR) -> LF, at most 2000 chars, no control chars except newline and tab. */
  function normNotes(s){
    const v = String(s === null || s === undefined ? '' : s).replace(/\r\n?/g, '\n');
    if(hasCtl(v, true)) return {ok: false, error: 'The notes have a character that cannot be saved.'};
    if(cpLen(v) > NOTES_MAX) return {ok: false, error: 'Notes can be up to ' + NOTES_MAX + ' characters.'};
    return {ok: true, value: v};
  }
  /* POST /calls/<id> body for the From field. remember = the "Remember for this number" box.
     -> {body} | {none: true} | {error}. Clearing the name never touches the number's remembered name (that has its
     own "Forget" button), so an empty box with Remember ticked can't wipe it by accident. */
  function fromBody(call, text, remember){
    const n = normFrom(text);
    if(!n.ok) return {error: n.error};
    const cur = (call && call.call_label) || '', numLabel = (call && call.number_label) || '';
    const v = n.value;
    if(v && !cur && v === numLabel) return {none: true};           // already showing as the remembered name
    const body = {};
    if(v !== cur) body.from = v || null;
    if(v && remember && call && call.can_remember === true && v !== numLabel) body.remember = true;
    if(!('from' in body) && !body.remember) return {none: true};
    return {body: body};
  }
  /* "Forget the remembered name": only offered when this call shows the number's name and has none of its own. */
  function canForget(call){ return !!call && call.can_remember === true && !call.call_label && !!call.number_label; }
  function forgetBody(){ return {from: null, remember: true}; }
  function notesBody(call, text){
    const n = normNotes(text);
    if(!n.ok) return {error: n.error};
    if(n.value === ((call && call.notes) || '')) return {none: true};
    return {body: {notes: n.value}};
  }
  /* POST .../accept body. remember must be asked for EXPLICITLY (the separate "every call from this number" button):
     a name heard in one call belongs to that call, and kids share their parents' phones. */
  function acceptBody(call, remember){
    const s = call && call.suggestion;
    if(!s || typeof s.name !== 'string') return null;
    const b = {name: s.name};
    if(remember === true && call.can_remember === true) b.remember = true;
    return b;
  }
  /* Lock-screen / car / watch metadata: GENERIC only. Never the From name or digits (they show outside the sign-in). */
  function msMeta(call){
    return {title: 'Christmas call · ' + charInfo(call).text, artist: timeText(call), album: 'Christmas Calls'};
  }
  /* A list entry (or a call linked to one) from the v4 test instance. Optional field: absent = real. */
  function isTest(x){ return !!x && x.test === true; }
  function last4(call){ const l = call && call.caller_last4; return typeof l === 'string' && L4_RE.test(l) ? l : ''; }
  /* The full number, or null. Only a strict US E.164 string that agrees with caller_last4 (when that is present). */
  function fullNum(x){
    const n = x && x.caller_number;
    if(typeof n !== 'string') return null;
    const m = NUM_RE.exec(n);
    if(!m) return null;
    const l = last4(x);
    if(l && l !== m[3]) return null;
    return {e164: n, text: '(' + m[1] + ') ' + m[2] + '-' + m[3]};
  }
  /* "(NXX) NXX-XXXX", else "…" + last 4, else ''. */
  function numText(x){ const f = fullNum(x); if(f) return f.text; const l = last4(x); return l ? '…' + l : ''; }
  /* "tel:+1..." only for a number that passed fullNum (and TEL_RE once more), else ''. */
  function telHref(x){ const f = fullNum(x); const h = f ? 'tel:' + f.e164 : ''; return TEL_RE.test(h) ? h : ''; }
  /* What the row calls the caller: the From name, else the number (full, else last 4), else "No caller ID".
     tel = the link for whichever part shows the number ('' when it is not a full number). */
  function callerText(call){
    const f = call && typeof call.from === 'string' ? call.from : '';
    const num = numText(call), tel = telHref(call);
    if(f) return {main: f, num: num, named: true, tel: tel};
    return {main: num || 'No caller ID', num: '', named: false, tel: tel};
  }
  /* The character chip. An elf call shows who the child picked. */
  function charInfo(call){
    const line = call && call.line, ch = call && call.character;
    if(line === 'santa') return {text: 'Santa', cls: 'santa'};
    if(line === 'grinch') return {text: 'Grinch', cls: 'grinch'};
    if(line === 'elf'){
      if(ch === 'santa') return {text: 'Santa (via elf)', cls: 'santa'};
      if(ch === 'grinch') return {text: 'Grinch (via elf)', cls: 'grinch'};
      if(ch === 'elf') return {text: 'Elf only', cls: 'elf'};
      return {text: 'Elf (pick unknown)', cls: 'unk'};
    }
    return {text: 'Unknown', cls: 'unk'};
  }
  function parsePac(s){
    const m = PAC_RE.exec(String(s || ''));
    return m ? {y: m[1], mo: m[2], d: m[3], h: m[4], mi: m[5], s: m[6], day: m[1] + '-' + m[2] + '-' + m[3]} : null;
  }
  const dayFmt = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Los_Angeles'});
  function pacDay(ts){ return dayFmt.format(new Date(ts * 1000)); }
  /* Pacific 'YYYY-MM-DD' for a call: the server's start_pacific, else start_ts converted. */
  function callDay(call){
    const p = parsePac(call && call.start_pacific);
    if(p) return p.day;
    return typeof (call && call.start_ts) === 'number' ? pacDay(call.start_ts) : '';
  }
  /* '4:05 PM' straight from the Pacific stamp (no time-zone maths in the browser). */
  function timeText(call){
    const p = parsePac(call && call.start_pacific);
    if(!p) return '';
    let h = +p.h; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + ':' + p.mi + ' ' + ap;
  }
  function durText(s){
    if(typeof s !== 'number' || !isFinite(s) || s < 0) return '';
    const t = Math.round(s);
    return t < 60 ? t + 's' : Math.floor(t / 60) + 'm ' + String(t % 60).padStart(2, '0') + 's';
  }
  function totalText(s){
    const t = Math.round(+s || 0);
    return t < 3600 ? durText(t) : Math.floor(t / 3600) + 'h ' + String(Math.floor(t % 3600 / 60)).padStart(2, '0') + 'm';
  }
  /* Calls (newest first) -> [{day, calls}] in that order. */
  function dayGroups(calls){
    const out = [], by = new Map();
    (calls || []).forEach(c => {
      const d = callDay(c) || 'unknown';
      let g = by.get(d);
      if(!g){ g = {day: d, calls: []}; by.set(d, g); out.push(g); }
      g.calls.push(c);
    });
    return out;
  }
  /* 'Today · Sat, Dec 12' / 'Yesterday · ...' / 'Fri, Dec 11' (+ year when not this year). today = Pacific day. */
  function dayLabel(day, today){
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
    if(!m) return 'Unknown day';
    const noon = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 20));
    const opts = {timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric'};
    if(!today || day.slice(0, 4) !== today.slice(0, 4)) opts.year = 'numeric';
    const txt = new Intl.DateTimeFormat('en-US', opts).format(noon);
    let yest = '';
    const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today || '');
    if(t) yest = new Date(Date.UTC(+t[1], +t[2] - 1, +t[3] - 1)).toISOString().slice(0, 10);
    return (day === today ? 'Today · ' : day === yest ? 'Yesterday · ' : '') + txt;
  }
  /* Download name built here (the server's Content-Disposition is not needed):
     xmas-<line>-<YYYYMMDD>-<HHMMSS>[-<From, letters and digits only>].wav */
  function dlName(call){
    const p = parsePac(call && call.start_pacific);
    const line = LINES.includes(call && call.line) ? call.line : 'call';
    const stamp = p ? p.y + p.mo + p.d + '-' + p.h + p.mi + p.s : 'unknown';
    const who = String((call && call.from) || '').replace(/[^A-Za-z0-9]+/g, '').slice(0, 30);
    return 'xmas-' + line + '-' + stamp + (who ? '-' + who : '') + '.wav';
  }
  function validCall(c){ return !!c && typeof c === 'object' && ID_RE.test(c.id || ''); }
  function listMessage(state){
    if(state === 'none') return 'No Christmas list yet. A list appears when a child tells Santa or the Grinch what they want.';
    if(state === 'purged') return 'The Christmas list was deleted after the season. Names you saved on calls are kept.';
    if(state === 'unreadable') return 'The Christmas list file cannot be read right now. The calls are fine; try again later.';
    return '';
  }
  function listCount(l){
    if(!l || l.list_state !== 'live') return 0;
    return (Array.isArray(l.kids) ? l.kids.length : 0);
  }
  function charTo(item){
    const who = item && item.character === 'grinch' ? 'the Grinch' : item && item.character === 'santa' ? 'Santa' : 'Santa or the Grinch';
    return 'to ' + who + (item && item.via_elf ? ' (via elf)' : '');
  }
  function flagChips(f){
    const out = [];
    if(f && f.emergency === true) out.push('Emergency flagged');
    if(f && f.distress === true) out.push('Upset flagged');
    return out;
  }
  function wishList(item){ return Array.isArray(item && item.wishes) ? item.wishes.filter(w => typeof w === 'string' && w.trim()) : []; }
  /* Replace one call in the list by id (after a save). Returns a new array. */
  function replaceCall(calls, c){ return (calls || []).map(x => x && c && x.id === c.id ? c : x); }
  /* Christmas list: test-instance entries come out of the kid cards into their own section.
     -> {kids: [{...kid, entries: real only}] (kids left with no real entry dropped), test: [ListItem]} */
  function splitTest(kids, unnamed){
    const test = [], out = [];
    (kids || []).forEach(k => {
      if(!k || typeof k.name !== 'string') return;
      const ents = Array.isArray(k.entries) ? k.entries : [];
      const real = ents.filter(e => !isTest(e));
      ents.forEach(e => { if(isTest(e)) test.push(e); });
      if(real.length) out.push(Object.assign({}, k, {entries: real}));
    });
    const un = (unnamed || []).filter(e => { if(isTest(e)){ test.push(e); return false; } return true; });
    test.sort((a, b) => (+(b && b.start_ts) || 0) - (+(a && a.start_ts) || 0));
    return {kids: out, unnamed: un, test: test};
  }
  return {ID_RE, LIST_ID_RE, FROM_MAX, NOTES_MAX, normFrom, normNotes, fromBody, canForget, forgetBody, notesBody,
    acceptBody, last4, fullNum, numText, telHref, TEL_RE, callerText, charInfo, parsePac, callDay, timeText, durText, totalText, dayGroups, dayLabel,
    dlName, validCall, listMessage, listCount, charTo, flagChips, wishList, replaceCall, msMeta, isTest, splitTest};
})();
if(typeof module === 'object' && module && module.exports) module.exports = P;
if(typeof window === 'undefined' || typeof document === 'undefined') return;   // node: helpers only

const API_BASE = 'https://kj7dts-server.tail34c6a5.ts.net/xmascallsapi';   // <- only line to change if the box moves
const OWNER = 'christiankholden@gmail.com';                                  // UX only: the server decides
const TZ = 'America/Los_Angeles';
const BLOB_CACHE = 3;                     // a 10-minute call is ~9.6 MB: keep at most 3 in memory
const REFRESH_MS = 60000;

let calls = [], listData = null, listLoaded = false, started = false, stopped = false;
let tab = 'calls', playingId = '', lastLoad = 0, loading = null;   // loading = the GET /calls in flight (a promise)
let saveEpoch = 0, loadAgain = false;     // a GET that started before the last save is stale: dropped, then re-run
const drafts = new Map();                 // call id -> {from?, notes?} typed but not saved (survives a refresh)
const remember = new Map();               // call id -> the "every call from this number" box (default OFF)
const msgs = new Map();                   // call id -> {kind, text, at}: the row message, re-shown after a redraw
const MSG_KEEP_MS = 20000;
const openEd = new Set();                 // call ids whose "Name & notes" is open
const blobs = new Map();                  // call id -> object URL (LRU)
const player = document.createElement('audio');
player.controls = true; player.preload = 'none';
player.setAttribute('controlsList', 'nodownload');

function $(id){ return document.getElementById(id); }
/* A phone number: an <a href="tel:..."> only when href passes TEL_RE (P.telHref already built it from a validated
   number), else plain text. Text always via textContent. */
function numEl(cls, text, href){
  if(typeof href === 'string' && P.TEL_RE.test(href)){ const a = mk('a', (cls ? cls + ' ' : '') + 'tel', text); a.href = href; return a; }
  return mk('span', cls, text);
}
function mk(tag, cls, text){ const e = document.createElement(tag); if(cls) e.className = cls; if(text !== undefined && text !== null) e.textContent = String(text); return e; }
function todayPT(){ return new Intl.DateTimeFormat('en-CA', {timeZone: TZ}).format(new Date()); }
const nowFmt = new Intl.DateTimeFormat('en-US', {timeZone: TZ, hour: 'numeric', minute: '2-digit'});

/* ---------- network (token() and api() copied from svr/holden/recordings.js) */
async function token(force){
  const u = firebase.auth().currentUser;
  if(!u) throw new Error('not signed in');
  return u.getIdToken(!!force);
}
async function errOf(r){
  const e = new Error('HTTP ' + r.status); e.code = r.status;
  try{ const j = await r.json(); if(j && typeof j.error === 'string'){ e.error = j.error; e.field = typeof j.field === 'string' ? j.field : ''; } }catch(x){}
  return e;
}
async function api(path, asBlob){
  let force = false;
  for(let i = 0; i < 2; i++){
    const tok = await token(force);
    let r;
    try{ r = await fetch(API_BASE + path, {headers: {'Authorization': 'Bearer ' + tok}, cache: 'no-store'}); }
    catch(x){ const e = new Error('server not reachable'); e.code = 0; throw e; }
    if(r.status === 401 && !force){ force = true; continue; }   // one retry with a fresh token (expired cache)
    if(r.status === 401){ const e = new Error('unauthorized'); e.code = 401; throw e; }
    if(!r.ok) throw await errOf(r);
    return asBlob ? r.arrayBuffer() : r.json();
  }
}
async function apiPost(path, body){
  let force = false;
  for(let i = 0; i < 2; i++){
    const tok = await token(force);
    let r;
    try{
      r = await fetch(API_BASE + path, {method: 'POST', cache: 'no-store',
        headers: {'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    }catch(x){ const e = new Error('server not reachable'); e.code = 0; throw e; }
    if(r.status === 401 && !force){ force = true; continue; }
    if(r.status === 401){ const e = new Error('unauthorized'); e.code = 401; throw e; }
    if(!r.ok) throw await errOf(r);
    return r.json();
  }
}

/* ---------- banners */
function setNet(kind, text){
  const n = $('net'); if(!n) return;
  n.hidden = !text; n.className = 'banner ' + (kind || 'warn'); n.textContent = text || '';
}
let flashT = null;
function flash(kind, text){
  const f = $('flash'); if(!f) return;
  f.className = 'banner ' + (kind || 'ok'); f.textContent = text; f.hidden = false;
  clearTimeout(flashT); flashT = setTimeout(() => { f.hidden = true; }, 4000);
}
/* A load failed: say why in the top banner. Returns true when the page should stop asking (not authorized). */
function fail(e, what){
  const c = e && e.code;
  if(c === 401){
    stopped = true;
    setNet('bad', 'Not authorized. This page is for the owner account only. Sign out and sign in with the owner Google account.');
    return true;
  }
  if(c === 0) setNet('warn', 'Server not reachable. The Christmas calls server on the home server is down or not installed yet. Retrying every minute.');
  else if(c === 503 && e.error === 'auth unavailable') setNet('warn', 'The server cannot check sign-ins right now (Google keys unavailable). Retrying every minute.');
  else if(c === 503) setNet('warn', 'The server is busy. Retrying every minute.');
  else setNet('warn', 'Could not load ' + what + ' (' + ((e && e.message) || e) + '). Retrying every minute.');
  return false;
}
/* A save failed: the message for the row. */
function saveErr(e){
  const c = e && e.code, er = e && e.error;
  if(c === 0) return 'Server not reachable. Nothing was saved.';
  if(c === 401) return 'Not authorized. Nothing was saved.';
  if(er === 'no_caller_number') return 'This call has no caller number, so the name cannot be remembered for the number.';
  if(er === 'suggestion_changed') return 'That suggestion changed. The list has been refreshed.';
  if(er === 'bad_field' && e.field === 'from') return 'That name cannot be saved (1 to ' + P.FROM_MAX + ' characters).';
  if(er === 'bad_field' && e.field === 'notes') return 'Those notes cannot be saved (up to ' + P.NOTES_MAX + ' characters).';
  if(er === 'no_change') return 'Nothing to change.';
  if(c === 429) return 'Too many saves in a minute. Wait a moment and try again.';
  if(c === 503) return 'The server is busy. Try again in a moment.';
  if(c === 404) return 'That call is no longer on the server.';
  return 'Could not save (' + ((e && e.message) || e) + ').';
}

/* ---------- calls */
/* One GET /calls at a time. A call while one is running queues ONE follow-up (never dropped) and returns the running
   load. A response whose request started before a save finished is thrown away (it would put the old label back) and
   the follow-up runs instead. */
function loadCalls(){
  if(stopped) return Promise.resolve();
  if(loading){ loadAgain = true; return loading; }
  loading = (async () => {
    try{ await loadCallsOnce(); }
    finally{
      loading = null;
      if(loadAgain && !stopped){ loadAgain = false; loadCalls(); }
    }
  })();
  return loading;
}
async function loadCallsOnce(){
  const ep = saveEpoch;
  try{
    const j = await api('/calls');
    if(ep !== saveEpoch){ loadAgain = true; return; }   // a save landed while this was in flight: stale
    calls = Array.isArray(j.calls) ? j.calls.filter(P.validCall) : [];
    calls.sort((a, b) => (+b.start_ts || 0) - (+a.start_ts || 0));
    lastLoad = Date.now();
    setNet('', '');
    renderCalls();
  }catch(e){
    fail(e, 'the calls');
    if(!lastLoad){                          // nothing shown yet: say so instead of "Loading calls..."
      const s = $('callsSum'); if(s) s.textContent = 'Calls not loaded yet.';
      const sub = $('sub'); if(sub) sub.textContent = 'The holiday phone line · times are Pacific';
    }
  }
}
function renderSummary(){
  const s = $('callsSum'), cnt = $('callsCnt');
  const total = calls.reduce((a, c) => a + (typeof c.dur_s === 'number' ? c.dur_s : 0), 0);
  if(cnt) cnt.textContent = calls.length ? String(calls.length) : '';
  if(s) s.textContent = (calls.length === 1 ? '1 call' : calls.length + ' calls') + (calls.length ? ' · ' + P.totalText(total) + ' in all' : '') +
    ' · updated ' + nowFmt.format(new Date());
  const sub = $('sub'); if(sub) sub.textContent = 'The holiday phone line · times are Pacific';
}
function renderCalls(){
  renderSummary();
  const box = $('callsBox'); if(!box) return;
  // keep focus (e.g. the Save button just pressed) across the redraw
  const fe = document.activeElement, fk = fe && box.contains(fe) ? fe.dataset.k || '' : '';
  box.textContent = '';
  if(!calls.length){
    box.appendChild(mk('div', 'empty', 'No calls yet. Calls show up here a minute or so after they end.'));
    box.lastChild.style.margin = '0 16px';
    return;
  }
  const today = todayPT();
  P.dayGroups(calls).forEach(g => {
    const h = mk('div', 'day');
    h.appendChild(mk('h2', '', P.dayLabel(g.day, today)));
    h.appendChild(mk('span', 'n', g.calls.length === 1 ? '1 call' : g.calls.length + ' calls'));
    box.appendChild(h);
    g.calls.forEach(c => box.appendChild(card(c)));
  });
  placePlayer();
  showMsgs();
  if(fk){ const e = box.querySelector('[data-k="' + CSS.escape(fk) + '"]'); if(e) e.focus({preventScroll: true}); }
}
function cardEl(id){ return document.getElementById('c-' + id); }
/* Put recent row messages ("Name saved.") back after a redraw wiped them. */
function showMsgs(only){
  const now = Date.now();
  msgs.forEach((m, id) => {
    if(now - m.at > MSG_KEEP_MS){ msgs.delete(id); return; }
    if(only && id !== only) return;
    paintMsg(id, m.kind, m.text);
  });
}
function redrawCard(c){
  const old = cardEl(c.id);
  if(!old) return renderCalls();
  const fe = document.activeElement, fk = fe && old.contains(fe) ? fe.dataset.k || '' : '';
  const nw = card(c);
  old.replaceWith(nw);
  placePlayer();
  showMsgs(c.id);
  if(fk){ const e = nw.querySelector('[data-k="' + CSS.escape(fk) + '"]'); if(e) e.focus({preventScroll: true}); }
  return nw;
}
function draft(id){ let d = drafts.get(id); if(!d){ d = {}; drafts.set(id, d); } return d; }
function clearDraft(id, field){ const d = drafts.get(id); if(!d) return; delete d[field]; if(!Object.keys(d).length) drafts.delete(id); }
function card(c){
  const el = mk('article', 'call' + (c.id === playingId ? ' playing' : ''));
  el.id = 'c-' + c.id; el.dataset.id = c.id;
  const top = mk('div', 'top');
  const pb = mk('button', 'pbtn', c.id === playingId && !player.paused ? '❚❚' : '▶');
  pb.dataset.k = c.id + ':play';
  pb.setAttribute('aria-label', (c.id === playingId && !player.paused ? 'Pause' : 'Play') + ' call at ' + P.timeText(c));
  pb.addEventListener('click', () => playCall(c.id));
  top.appendChild(pb);
  const main = mk('div', 'main');
  const l1 = mk('div', 'l1');
  l1.appendChild(mk('span', 'time', P.timeText(c) || '—'));
  const d = P.durText(c.dur_s); if(d) l1.appendChild(mk('span', 'len', d));
  const ci = P.charInfo(c); l1.appendChild(mk('span', 'cchip ' + ci.cls, ci.text));
  if(P.isTest(c)) l1.appendChild(mk('span', 'cchip unk', 'Test'));
  main.appendChild(l1);
  const l2 = mk('div', 'l2'), ct = P.callerText(c);
  l2.appendChild(ct.named ? mk('span', 'who', ct.main) : numEl('who none', ct.main, ct.tel));
  if(ct.num) l2.appendChild(numEl('num', ct.num, ct.tel));
  if(c.from_src === 'number') l2.appendChild(mk('span', 'rem', 'remembered'));
  main.appendChild(l2);
  const fl = P.flagChips(c.flags);
  if(fl.length){ const f = mk('div', 'flags'); fl.forEach(t => f.appendChild(mk('span', 'flag', t))); main.appendChild(f); }
  top.appendChild(main);
  const dl = mk('button', 'dlbtn', '⬇ Download');
  dl.dataset.k = c.id + ':dl'; dl.title = 'Download this call (WAV)';
  dl.setAttribute('aria-label', 'Download call at ' + P.timeText(c));
  dl.addEventListener('click', () => download(c.id, dl));
  top.appendChild(dl);
  el.appendChild(top);
  if(c.notes) el.appendChild(mk('div', 'notes-view', c.notes));
  el.appendChild(mk('div', 'pslot'));
  if(c.suggestion && typeof c.suggestion.name === 'string') el.appendChild(suggRow(c));
  el.appendChild(editBox(c));
  // the row message sits outside "Name & notes", so it shows even when that is closed (e.g. after Use)
  const msg = mk('div', 'msg rowmsg'); msg.dataset.role = 'msg'; msg.setAttribute('aria-live', 'polite');
  el.appendChild(msg);
  return el;
}
/* The heard name: two VISIBLE choices, never a hidden default. "This call" is the plain one; "every call from the
   number" is a separate button that says which number and what it replaces. */
function suggRow(c){
  const r = mk('div', 'sugg');
  const st = mk('div', 'st'); st.appendChild(document.createTextNode('Heard in the call: ')); st.appendChild(mk('b', '', c.suggestion.name));
  if(P.isTest(c)) st.appendChild(mk('span', 'cchip unk', 'Test'));
  r.appendChild(st);
  const opts = [{rem: false, text: 'Use for this call', k: ':accept'}];
  if(c.can_remember === true){
    const nt = P.numText(c), nl = c.number_label || '';
    opts.push({rem: true, k: ':acceptall', cls: 'alt',
      text: 'Use for this and later calls from ' + (nt || 'this number') + (nl && nl !== c.suggestion.name ? ' (replaces “' + nl + '”)' : '')});
  }
  const bs = mk('div', 'sbtns');
  opts.forEach(o => {
    const b = mk('button', o.cls || '', o.text);
    b.dataset.k = c.id + o.k;
    b.addEventListener('click', () => accept(c.id, b, o.rem));
    bs.appendChild(b);
  });
  r.appendChild(bs);
  return r;
}
function editBox(c){
  const det = mk('details', 'ed'); det.open = openEd.has(c.id);
  det.addEventListener('toggle', () => { if(det.open) openEd.add(c.id); else openEd.delete(c.id); });
  const sm = mk('summary', '', c.from ? 'Name & notes' : 'Add a name' + (c.notes ? '' : ' & notes'));
  sm.dataset.k = c.id + ':sum';
  det.appendChild(sm);
  const d = drafts.get(c.id) || {};
  const fid = 'from-' + c.id, nid = 'notes-' + c.id;
  const lf = mk('label', 'lb', 'From (who called)'); lf.htmlFor = fid; det.appendChild(lf);
  const fr = mk('div', 'frow');
  const fi = mk('input'); fi.id = fid; fi.type = 'text'; fi.maxLength = 60; fi.autocomplete = 'off'; fi.dataset.k = c.id + ':from';
  fi.setAttribute('autocapitalize', 'words'); fi.spellcheck = false;
  fi.value = 'from' in d ? d.from : (c.call_label || '');
  fi.placeholder = c.number_label ? c.number_label + ' (remembered)' : 'e.g. Grandma';
  fi.addEventListener('input', () => { draft(c.id).from = fi.value; });
  fi.addEventListener('keydown', ev => { if(ev.key === 'Enter'){ ev.preventDefault(); saveFrom(c.id, fs); } });
  const fs = mk('button', 'primary', 'Save'); fs.dataset.k = c.id + ':savefrom';
  fs.addEventListener('click', () => saveFrom(c.id, fs));
  fr.appendChild(fi); fr.appendChild(fs); det.appendChild(fr);
  const can = c.can_remember === true;
  const lab = mk('label', 'chk' + (can ? '' : ' off'));
  const cb = mk('input'); cb.type = 'checkbox'; cb.dataset.k = c.id + ':rem';
  cb.disabled = !can; cb.checked = can && remember.get(c.id) === true;      // off unless ticked by hand
  cb.addEventListener('change', () => { remember.set(c.id, cb.checked); });
  lab.appendChild(cb);
  lab.appendChild(mk('span', '', can ? 'Also use this name for this and later calls from ' + (P.numText(c) || 'this number') +
      ' that have no name of their own' + (c.number_label ? '; replaces “' + c.number_label + '”' : '')
    : 'No caller number on this call: the name is for this call only'));
  det.appendChild(lab);
  if(P.canForget(c)){
    const fg = mk('button', 'linkbtn', 'Forget the remembered name for this number');
    fg.dataset.k = c.id + ':forget';
    fg.addEventListener('click', () => forget(c.id, fg));
    det.appendChild(fg);
  }
  const ln = mk('label', 'lb', 'Notes'); ln.htmlFor = nid; det.appendChild(ln);
  const ta = mk('textarea'); ta.id = nid; ta.rows = 3; ta.maxLength = P.NOTES_MAX + 50; ta.dataset.k = c.id + ':notes';
  ta.value = 'notes' in d ? d.notes : (c.notes || '');
  ta.placeholder = 'Anything to remember about this call';
  ta.addEventListener('input', () => { draft(c.id).notes = ta.value; });
  det.appendChild(ta);
  const nr = mk('div', 'nrow');
  const ns = mk('button', 'primary', 'Save notes'); ns.dataset.k = c.id + ':savenotes';
  ns.addEventListener('click', () => saveNotes(c.id, ns));
  nr.appendChild(ns);
  det.appendChild(nr);
  return det;
}
function callById(id){ return calls.find(x => x.id === id) || null; }
function rowMsg(id, kind, text){
  if(text) msgs.set(id, {kind: kind, text: text, at: Date.now()}); else msgs.delete(id);
  paintMsg(id, kind, text);
}
function paintMsg(id, kind, text){
  const el = cardEl(id); if(!el) return;
  const m = el.querySelector('[data-role="msg"]'); if(!m) return;
  m.className = 'msg rowmsg' + (kind ? ' ' + kind : ''); m.textContent = text || '';
}
/* Send one edit. On success the server's recomputed call replaces ours; a remembered name can change other calls
   from the same number, so those reload too. */
async function post(id, path, body, btn, okText, field){
  const old = btn ? btn.textContent : '';
  if(btn){ btn.disabled = true; btn.textContent = 'Saving…'; }
  let ok = false;
  try{
    const j = await apiPost(path, body);
    saveEpoch++;                            // any GET /calls already in flight now holds old data: drop it
    if(field) (Array.isArray(field) ? field : [field]).forEach(f => clearDraft(id, f));
    if(j && P.validCall(j.call)){ calls = P.replaceCall(calls, j.call); redrawCard(j.call); }
    ok = true;
    rowMsg(id, 'ok', okText);
    flash('ok', okText);
    if(body.remember) loadCalls();          // a number's name shows on its other calls too: reload them
  }catch(e){
    const t = saveErr(e);
    if(e && e.error === 'suggestion_changed') loadCalls();
    rowMsg(id, 'err', t);
    if(e && e.code === 401) fail(e, 'the calls');
  }finally{
    const b = cardEl(id) && btn && document.contains(btn) ? btn : null;
    if(b){ b.disabled = false; b.textContent = old; }
  }
  return ok;
}
function saveFrom(id, btn){
  const c = callById(id); if(!c) return;
  const el = cardEl(id), fi = el && el.querySelector('input[type=text]'), cb = el && el.querySelector('input[type=checkbox]');
  const r = P.fromBody(c, fi ? fi.value : '', !!(cb && cb.checked && !cb.disabled));
  if(r.error){ rowMsg(id, 'err', r.error); return; }
  if(r.none){ clearDraft(id, 'from'); rowMsg(id, '', 'Nothing to change.'); return; }
  const b = r.body;
  const t = !('from' in b) ? 'Now used for this and later calls from this number.' : b.from === null ? 'Name cleared for this call.' : b.remember ? 'Saved for this call and later calls from this number.' : 'Name saved for this call.';
  post(id, '/calls/' + id, b, btn, t, 'from');
}
function saveNotes(id, btn){
  const c = callById(id); if(!c) return;
  const el = cardEl(id), ta = el && el.querySelector('textarea');
  const r = P.notesBody(c, ta ? ta.value : '');
  if(r.error){ rowMsg(id, 'err', r.error); return; }
  if(r.none){ clearDraft(id, 'notes'); rowMsg(id, '', 'Nothing to change.'); return; }
  post(id, '/calls/' + id, r.body, btn, r.body.notes ? 'Notes saved.' : 'Notes cleared.', 'notes');
}
function forget(id, btn){
  const c = callById(id); if(!c || !P.canForget(c)) return;
  post(id, '/calls/' + id, P.forgetBody(), btn, 'The remembered name for this number was forgotten.', 'from');
}
function accept(id, btn, rem){
  const c = callById(id); if(!c) return;
  const b = P.acceptBody(c, rem === true);
  if(!b) return;
  post(id, '/calls/' + id + '/accept', b, btn,
    b.remember ? 'Name saved for this and later calls from this number.' : 'Name saved for this call.', 'from');
}

/* ---------- audio (fetch with the Bearer header -> Blob 'audio/wav' -> object URL; LRU of 3) */
async function blobUrl(id){
  if(blobs.has(id)){ const u = blobs.get(id); blobs.delete(id); blobs.set(id, u); return u; }
  const buf = await api('/audio/' + encodeURIComponent(id), true);
  const u = URL.createObjectURL(new Blob([buf], {type: 'audio/wav'}));
  blobs.set(id, u);
  while(blobs.size > BLOB_CACHE){
    let ev = null;
    for(const k of blobs.keys()){ if(k !== playingId && k !== id){ ev = k; break; } }
    if(!ev) break;
    URL.revokeObjectURL(blobs.get(ev)); blobs.delete(ev);
  }
  return u;
}
/* iOS only lets a page start audio from a tap. The tap starts a fetch first, so the element is unlocked with a tiny
   silent clip inside the tap itself; the real play() a moment later is then allowed. (From recordings.js.) */
let unlocked = false, silentUrl = '', silentOn = false;
function unlockAudio(){
  if(unlocked) return;
  unlocked = true;
  try{
    if(!silentUrl){
      const n = 400, ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);   // 50 ms of 8 kHz silence
      const w = (o, s) => { for(let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
      v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true);
      v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      silentUrl = URL.createObjectURL(new Blob([ab], {type: 'audio/wav'}));
    }
    silentOn = true; loadedId = ''; player.src = silentUrl;
    const p = player.play(); if(p && p.catch) p.catch(() => {});
  }catch(e){ silentOn = false; }
}
function placePlayer(){
  if(!playingId){ if(player.parentNode) player.remove(); return; }
  const el = cardEl(playingId), slot = el && el.querySelector('.pslot');
  if(slot && player.parentNode !== slot) slot.appendChild(player);
}
function markPlaying(){
  document.querySelectorAll('.call').forEach(el => {
    const on = el.dataset.id === playingId;
    el.classList.toggle('playing', on);
    const b = el.querySelector('.pbtn');
    if(b){ const p = on && !player.paused && !silentOn; b.textContent = p ? '❚❚' : '▶'; b.classList.remove('busy'); }
  });
}
let playSeq = 0, loadedId = '';            // loadedId: the call whose blob is in the player now
function playErr(e){
  const c = e && e.code;
  if(c === 0) return 'Server not reachable, so the call cannot play.';
  if(c === 401) return 'Not authorized to play calls.';
  if(c === 404) return 'That recording is no longer on the server.';
  if(c === 503) return 'The server is busy. Try again in a moment.';
  return 'Could not play that call' + (e && e.message ? ' (' + e.message + ')' : '') + '.';
}
async function playCall(id){
  const c = callById(id); if(!c) return;
  if(id === playingId && loadedId === id){
    if(player.paused){ player.play().catch(() => {}); } else player.pause();
    return;
  }
  unlockAudio();
  const seq = ++playSeq;
  playingId = id; placePlayer(); markPlaying();
  const el = cardEl(id), b = el && el.querySelector('.pbtn'); if(b){ b.classList.add('busy'); b.textContent = '…'; }
  try{
    const u = await blobUrl(id);
    if(seq !== playSeq) return;
    silentOn = false;
    player.src = u; loadedId = id;
    msMeta(c);
    await player.play();
  }catch(e){
    if(seq !== playSeq || (e && e.name === 'AbortError')) return;
    if(e && e.name === 'NotAllowedError'){ silentOn = false; flash('warn', 'The browser blocked playback. Tap play again.'); }
    else{ playingId = ''; loadedId = ''; placePlayer(); flash('warn', playErr(e)); if(e && e.code === 401) fail(e, 'the calls'); }
  }
  markPlaying();
}
async function download(id, btn){
  const c = callById(id); if(!c) return;
  const old = btn.textContent; btn.disabled = true; btn.textContent = '…';
  try{
    const u = await blobUrl(id);
    const a = document.createElement('a');
    a.href = u; a.download = P.dlName(c);
    document.body.appendChild(a); a.click(); a.remove();
  }catch(e){ flash('warn', e && e.code === 0 ? 'Server not reachable.' : 'Could not download that call (' + ((e && e.message) || e) + ').'); }
  finally{ btn.disabled = false; btn.textContent = old; }
}
const MS = navigator.mediaSession || null;
function msMeta(c){
  if(!MS || typeof MediaMetadata !== 'function') return;
  try{ MS.metadata = new MediaMetadata(P.msMeta(c)); }catch(e){}   // generic: no name, no digits (lock screen, car)
}
player.addEventListener('play', markPlaying);
player.addEventListener('pause', markPlaying);
player.addEventListener('ended', () => { if(silentOn){ silentOn = false; return; } markPlaying(); });

/* ---------- Christmas lists */
async function loadList(){
  if(stopped) return;
  try{
    const j = await api('/list');
    listData = j && typeof j === 'object' ? j : null; listLoaded = true;
    setNet('', '');
    renderList();
  }catch(e){ if(!fail(e, 'the Christmas lists') && !listLoaded) renderListError(); }
}
function renderListError(){
  const box = $('listBox'); if(!box) return;
  box.textContent = '';
  const e = mk('div', 'empty', 'The Christmas lists could not be loaded. Retrying every minute.'); e.style.margin = '0 16px';
  box.appendChild(e);
}
const pdFmt = new Intl.DateTimeFormat('en-US', {timeZone: TZ, month: 'long', day: 'numeric'});
function renderList(){
  const box = $('listBox'), cnt = $('listCnt'); if(!box) return;
  box.textContent = '';
  const l = listData || {list_state: 'unreadable'};
  const n = P.listCount(l); if(cnt) cnt.textContent = n ? String(n) : '';
  const msg = P.listMessage(l.list_state);
  if(l.list_state !== 'live' || msg){
    const p = mk('div', 'panel'); p.appendChild(mk('h2', '', 'Christmas Lists'));
    p.appendChild(mk('div', 'empty', msg || 'Nothing to show.'));
    box.appendChild(p);
    return;
  }
  // test-instance entries (if the server marks any) never sit in a child's card: they get their own section
  const sp = P.splitTest(Array.isArray(l.kids) ? l.kids : [], Array.isArray(l.unnamed) ? l.unnamed : []);
  const kids = sp.kids, unnamed = sp.unnamed, tests = sp.test;
  if(cnt) cnt.textContent = kids.length ? String(kids.length) : '';
  // The server picks each card's name: the first name Santa heard, else the call's From name, else "No name heard".
  const intro = mk('div', 'lintro', 'What each child asked for, one card per child: the name Santa heard, or the call\'s From name if no name was heard. Tap a call to hear it.' +
    (typeof l.purge_after_ts === 'number' ? ' The list is deleted on ' + pdFmt.format(new Date(l.purge_after_ts * 1000)) + '; names you save on calls stay.' : ''));
  box.appendChild(intro);
  if(!kids.length && !unnamed.length && !tests.length){
    const e = mk('div', 'empty', 'No wishes yet this season.'); e.style.margin = '0 16px'; box.appendChild(e); return;
  }
  if(kids.length){
    const g = mk('div', 'kids');
    kids.forEach(k => {
      if(!k || typeof k.name !== 'string') return;
      const ents = Array.isArray(k.entries) ? k.entries : [];
      const c = mk('article', 'kid');
      c.appendChild(mk('h3', '', k.name));
      c.appendChild(mk('div', 'kn', ents.length === 1 ? '1 call' : ents.length + ' calls'));
      ents.forEach(it => c.appendChild(entry(it)));
      g.appendChild(c);
    });
    box.appendChild(g);
  }
  if(unnamed.length){
    box.appendChild(mk('h2', 'secth', 'No name heard'));
    const g = mk('div', 'kids');
    const c = mk('article', 'kid');
    c.appendChild(mk('div', 'kn', unnamed.length === 1 ? '1 call' : unnamed.length + ' calls'));
    unnamed.forEach(it => c.appendChild(entry(it)));
    g.appendChild(c);
    box.appendChild(g);
  }
  if(tests.length){
    box.appendChild(mk('h2', 'secth', 'Test calls (not a child\'s list)'));
    const g = mk('div', 'kids');
    const c = mk('article', 'kid test');
    c.appendChild(mk('div', 'kn', tests.length === 1 ? '1 call' : tests.length + ' calls'));
    tests.forEach(it => c.appendChild(entry(it)));
    g.appendChild(c);
    box.appendChild(g);
  }
}
function entry(it){
  const e = mk('div', 'ent');
  const h = mk('div', 'eh');
  const p = P.parsePac(it && it.start_pacific);
  const today = todayPT();
  h.appendChild(mk('span', '', (p ? P.dayLabel(p.day, today) + ' · ' + P.timeText(it) : '') ));
  h.appendChild(mk('span', 'cchip ' + (it && it.character === 'grinch' ? 'grinch' : 'santa'), P.charTo(it)));
  if(P.isTest(it)) h.appendChild(mk('span', 'cchip unk', 'Test'));
  e.appendChild(h);
  const named = !!(it && typeof it.from === 'string' && it.from), nt = P.numText(it);
  if(named || nt){
    const ef = mk('div', 'ef', 'From: ');
    ef.appendChild(named ? document.createTextNode(it.from) : numEl('', nt, P.telHref(it)));
    e.appendChild(ef);
  }
  const fl = P.flagChips(it);
  if(fl.length){ const f = mk('div', 'flags'); fl.forEach(t => f.appendChild(mk('span', 'flag', t))); e.appendChild(f); }
  const ws = P.wishList(it);
  if(ws.length){ const ul = mk('ul', 'wishes'); ws.forEach(w => ul.appendChild(mk('li', '', w))); e.appendChild(ul); }
  else e.appendChild(mk('div', 'nowish', 'No wishes written down.'));
  const eb = mk('div', 'eb');
  if(it && typeof it.call_id === 'string' && P.ID_RE.test(it.call_id)){
    const b = mk('button', '', '▶ Play this call');
    b.addEventListener('click', () => { unlockAudio(); goToCall(it.call_id, true); });
    eb.appendChild(b);
    const s = mk('button', 'linkbtn', 'Show the call');
    s.style.marginLeft = '12px';
    s.addEventListener('click', () => goToCall(it.call_id, false));
    eb.appendChild(s);
  } else eb.appendChild(mk('span', 'msg', 'Recording not matched to this list entry.'));
  e.appendChild(eb);
  return e;
}
async function goToCall(id, play){
  showTab('calls', true);
  if(!callById(id)) await loadCalls();
  const el = cardEl(id);
  if(!el){ flash('warn', 'That call is not on the server.'); return; }
  el.scrollIntoView({behavior: 'smooth', block: 'start'});
  el.classList.remove('hl'); void el.offsetWidth; el.classList.add('hl');
  if(play && playingId !== id) playCall(id);
}

/* ---------- tabs (#calls default, #list) */
function showTab(t, setHash){
  tab = t === 'list' ? 'list' : 'calls';
  ['calls', 'list'].forEach(x => {
    const b = $('tabbtn-' + x), s = $('tab-' + x);
    if(b) b.setAttribute('aria-selected', String(x === tab));
    if(s) s.hidden = x !== tab;
  });
  if(setHash){ try{ history.replaceState(null, '', '#' + tab); }catch(e){ location.hash = tab; } }
  if(tab === 'list') loadList();
}
function hashTab(){ return location.hash === '#list' ? 'list' : 'calls'; }

/* ---------- refresh: every minute while the page is open, never under the owner's fingers */
function busy(){
  const a = document.activeElement;
  if(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return true;
  return !!playingId && !player.paused;
}
function tick(force){
  if(stopped || document.visibilityState === 'hidden') return;
  if(tab === 'calls'){ if(force || !busy()) loadCalls(); }
  else loadList();
}

function start(){
  if(started) return;
  started = true;
  $('tabs').hidden = false;
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
  window.addEventListener('hashchange', () => showTab(hashTab(), false));
  $('refresh').addEventListener('click', () => { stopped = false; loadCalls(); if(listLoaded) loadList(); });
  showTab(hashTab(), false);
  loadCalls();
  if(tab !== 'list') loadList();          // the tab count; cheap
  setInterval(() => tick(false), REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && Date.now() - lastLoad > REFRESH_MS) tick(false); });
}
function ownerOnly(u){
  const o = $('owner'); if(!o) return;
  o.hidden = false; o.textContent = '';
  o.appendChild(mk('div', '', 'Owner only.'));
  o.appendChild(mk('div', 'sub', 'This page is for the owner account. You are signed in as ' + ((u && u.email) || 'someone else') + '.'));
  const s = $('sub'); if(s) s.textContent = 'Owner only';
}

const so = $('signout');
if(so) so.addEventListener('click', ev => { ev.preventDefault(); firebase.auth().signOut().then(() => location.reload()); });
firebase.auth().onAuthStateChanged(function(u){
  if(!u) return;                                         // portal-auth.js sends a signed-out visitor to /portal-login
  if(String(u.email || '').toLowerCase() !== OWNER){ ownerOnly(u); return; }
  start();
});
})();
