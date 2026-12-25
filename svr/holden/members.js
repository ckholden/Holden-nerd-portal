/* members.js -- the Members tab on /svr/holden (2026-12-24; loaded after the page's main script and hm-features.js).
   Christian's side of HOLDEN DMR sign-up: people sign up by themselves. Here he says yes or no to the ones the server can't
   check, lets a callsign in ahead of time, sees who is a member and whether their hotspot is on, suspends one person, turns
   all members off, opens or closes sign-ups, and makes a recovery link for a member who lost everything.
   Ops go to holdenmaster-feed as members.* (selfcare-20261224/CONTRACT.md section 8). Suspend and All members off are one
   tap: no dialog, no fresh sign-in, no limit. Approve and No are one tap too.
   Rules kept here:
     - everything that came from outside goes in with textContent, never as HTML;
     - no answer is shown as "can't tell", never as off;
     - a recovery link is shown once and is kept nowhere.
   The helpers at the top have no page access and are tested with node (tests/test_page.mjs). */
(function (root) {
  'use strict';
  const TG = {33611: 'HOLDEN 1', 9990: 'PARROT', 9991: 'RADIO CHK'};
  const NO_REACH = "Can't reach the master. This list may be out of date.";
  const OLD_S = 90;                      // a list older than this is not shown as current

  const SAY = {
    helper_down: "The members part on the server isn't running.",
    no_answer: "The server didn't say if that worked. Look at the list before you try again.",
    taken: "That callsign or DMR ID can't be used. It's on HOLDEN already, it's one of ours, or that person was removed.",
    full: 'HOLDEN is full right now.',
    limit: 'That limit is reached.',
    paused: 'Member changes are stopped right now. Press "Take changes again" first.',
    not_ready: "The members part on the server isn't ready yet.",
    not_confirmed: "Saved, but we can't tell if it took effect.",
    not_found: 'The server no longer has that one. The list is being loaded again.',
    no_id_list: "The server can't read its DMR ID list, so no link was made. Try again later."
  };
  /* the same codes, where they mean something else */
  const SAY_OP = {
    'members.approve': {taken: "That callsign or DMR ID can't be used any more. The request is closed.",
      bad_request: 'That license date was not taken. Pick another one.', not_found: 'That request is gone: they stopped, or it ran out. The list is being loaded again.',
      full: 'HOLDEN is full right now. Remove a member first, or say no.'},
    'members.expect_add': {taken: "That callsign can't be used. It's on HOLDEN already, it's one of ours, or that person was removed. If they were removed and you want them back, tick the box.",
      rate_limited: 'There are 20 callsigns on the list already. Remove one first.'}
  };
  /* what to say for a failed members.* answer, or '' to use the page's own words */
  function sayError(r, op) {
    const e = (r && r.error) || {}, d = (e.detail && typeof e.detail === 'object') ? e.detail : {}, own = SAY_OP[op] || {};
    if (typeof d.code === 'string' && Object.prototype.hasOwnProperty.call(own, d.code)) return own[d.code];
    if (d.code === 'id_not_listed' || d.code === 'id_mismatch') return String(e.message || '').slice(0, 200) + '.';
    if (typeof d.code === 'string' && Object.prototype.hasOwnProperty.call(SAY, d.code)) return SAY[d.code];
    return '';
  }
  /* an answer that means "the server side of this tab isn't there yet" */
  function notInstalled(r) {
    const e = (r && r.error) || {};
    return !!r && (r.http === 501 || (r.http === 400 && /unknown op/i.test(String(e.message || ''))));
  }

  /* applied -> what to tell Christian after Suspend, All off and the like */
  function appliedText(what, applied) {
    if (applied === 'yes') return {lvl: 'ok', text: what + ' Done.'};
    if (applied === 'pending') return {lvl: 'info', text: what + " Saved. Members can't connect yet anyway: that part of HOLDEN isn't switched on."};
    return {lvl: 'bad', text: what + " Saved, but we can't tell if it took effect. Look again in a minute, or press it again."};
  }

  /* one hotspot -> {led, text}. stale = the list itself is old, so nothing in it is current */
  function hotspotState(h, stale) {
    h = h || {};
    if (stale) return {led: 'unk', text: "Can't tell right now"};
    if (h.live === 'on') return {led: 'up', text: 'On'};
    if (h.live === 'off') return {led: 'down', text: 'Off'};
    if (h.live === 'idle') return {led: 'down', text: 'Switched off after 180 quiet days'};
    if (h.live === 'all_off') return {led: 'down', text: 'Off, like all members'};
    if (h.live === 'pending') return {led: 'unk', text: 'Waiting: HOLDEN is not switched on for members yet'};
    return {led: 'unk', text: "Can't tell right now"};
  }

  /* the line about the master itself -> {cls, text} */
  function masterLine(d) {
    d = d || {};
    if (d.layer === 'members') {
      if (d.file_version !== null && d.live_version !== null && d.file_version === d.live_version)
        return d.all_off ? {cls: 'okt', text: 'The master has the latest changes, so no member can connect.'} : {cls: 'okt', text: 'The master is taking members, and it has the latest changes.'};
      return {cls: 'warnt', text: "The master hasn't confirmed the latest change yet."};
    }
    if (d.layer === 'base') return {cls: 'badt', text: "The members part isn't running on the master, so no member can connect. The family isn't affected."};
    return {cls: 'dimt', text: "No report from the master about members. That's normal until HOLDEN is switched on for them."};
  }

  const RENEW = 'US renewals come in by themselves. Type a date only for others.';
  /* days left until a license end date (YYYY-MM-DD) stops someone talking -> {cls, text}. It counts to 08:00 UTC the day after. */
  function licence(date, nowMs) {
    const t = /^\d{4}-\d\d-\d\d$/.test(String(date || '')) ? Date.parse(date + 'T00:00:00Z') : NaN;
    if (isNaN(t)) return {cls: 'warnt', text: 'License date: not known'};
    if (nowMs >= t + 32 * 3600e3) return {cls: 'badt', text: 'License date passed on ' + date + '. They can listen, but not talk. ' + RENEW};
    const days = Math.floor((t - nowMs) / 86400e3) + 1;
    return days <= 60 ? {cls: 'warnt', text: 'License date: ' + date + ', soon. ' + RENEW} : {cls: '', text: 'License date: ' + date};
  }
  /* why the master dropped what a member sent, in the last 10 minutes */
  const WHY = {other_id: "their radio sends an ID that isn't on their account", other_tg: "they used a talkgroup they don't have",
    private: 'their radio made a private call', data: 'their radio sent data, not voice', slot1: 'they used slot 1', too_long: 'they talked longer than 3 minutes',
    licence: 'their license date has passed', wait: 'they have to wait after talking too long'};
  function problemText(p) { return typeof p === 'string' && Object.prototype.hasOwnProperty.call(WHY, p) ? 'Blocked: ' + WHY[p] : p ? 'Something they sent was blocked' : ''; }

  function tgNames(l) { return (Array.isArray(l) ? l : []).map(t => TG[t] || ('TG ' + t)).join(', ') || 'no talkgroups'; }
  function cleanCall(v) { return String(v || '').trim().toUpperCase(); }
  function checkDate(v, nowMs) {
    const l = licence(v, nowMs);
    if (/not known/.test(l.text)) return 'Pick the date their license ends.';
    if (l.cls === 'badt') return "That license date has passed, so they can't talk on HOLDEN.";
    if (Date.parse(v + 'T00:00:00Z') > nowMs + 11 * 366 * 86400e3) return 'That date is too far ahead. A license lasts 10 years.';
    return '';
  }
  function checkCall(call) { return /^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{3,8}$/.test(call) ? '' : 'Type a callsign, like W7ABC.'; }

  /* why somebody waits for Christian -> one plain sentence */
  function whyWaiting(a) {
    a = a || {};
    if (a.proved) return "Checked. Only today's limit, a full server or closed sign-ups held it.";
    if (a.why === 'foreign') return 'Not a US callsign. Look up their license date.';
    if (a.why === 'no_licence') return 'The FCC list has no current license for this callsign.';
    if (a.why === 'file_old') return 'The FCC list on our server is out of date.';
    if (a.why === 'two_names') return 'The DMR ID list has this callsign under more than one name. It may have belonged to somebody else before.';
    return "They don't use BrandMeister.";
  }
  /* what Christian has to know before he taps Approve -> sentences. apps = everybody who is signing up now */
  function warnings(a, apps) {
    const same = (apps || []).filter(x => x.call === a.call).length;
    return [same > 1 ? same + ' people are signing up with this callsign. At most one of them is right.' : '',
      a.free === false ? "You can't approve this one. The callsign or DMR ID is on HOLDEN already, it's one of ours, or that person was removed." : '',
      a.proved ? '' : 'Nobody has shown this callsign is theirs. Anyone could have typed it.' + (a.free === false ? '' : ' Call or write them at an address you already know before you tap Approve.')].filter(Boolean);
  }
  const HOW = {expected: 'on your list', brandmeister: 'BrandMeister check', christian: 'you approved it'};
  function howJoined(how) { return typeof how === 'string' && Object.prototype.hasOwnProperty.call(HOW, how) ? ', ' + HOW[how] : ''; }

  /* can the server check callsigns? -> {cls, text}. home = what the feed last told the helper */
  function healthLine(home, nowMs) {
    if (!home || typeof home.at !== 'number' || nowMs - home.at * 1000 > 120000 || home.ids_ok !== true)
      return {cls: 'warnt', text: "The page can't check callsigns right now, so nobody new can sign up."};
    const day = typeof home.licence_at === 'number' ? new Date(home.licence_at * 1000).toISOString().slice(0, 10) : '';
    return {cls: home.licence_ok && home.bm ? 'okt' : 'warnt', text: 'DMR ID list: OK. FCC list: ' + (home.licence_ok ? 'OK, from ' + day : day ? 'too old, from ' + day : 'not there yet') +
      '. BrandMeister check: ' + (home.bm ? 'on' : 'off') + '.'};
  }

  const pure = {TG, SAY, NO_REACH, OLD_S, sayError, notInstalled, appliedText, hotspotState, masterLine, licence, problemText, checkDate, tgNames, cleanCall, checkCall, whyWaiting, warnings, howJoined, healthLine};
  if (typeof module === 'object' && module.exports) { module.exports = pure; return; }
  if (typeof document === 'undefined') return;

  // ------------------------------------------------------------------ page (browser only)
  const g = root;
  /* global REAUTH_OPS, ACT, TAB, stopped */
  ['members.invite', 'members.expect_add', 'members.resume', 'members.remove', 'members.licence', 'members.all_on', 'members.unpause'].forEach(o => REAUTH_OPS.add(o));
  const st = {d: null, at: 0, tried: 0, busy: false, err: '', none: false, waitUntil: 0, sending: new Set(), dates: {}, said: {}, picking: 0};
  const LIST_MS = 30000, BACK_MS = 300000;

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function put(p, ...kids) { kids.forEach(k => { if (k) p.appendChild(k); }); return p; }
  function button(text, act, arg, cls, off) {
    const b = h('button', cls, text);
    b.type = 'button'; b.dataset.act = act;
    if (arg !== undefined && arg !== null) b.dataset.arg = String(arg);
    b.disabled = !!off;
    return b;
  }
  function stale() { return !!st.err || !st.d || Date.now() - st.at > OLD_S * 1000; }
  function find(id) { return ((st.d && st.d.members) || []).find(m => String(m.dmr_id) === String(id)); }

  async function load() {
    if (st.busy || Date.now() < st.waitUntil || !g.isOwner()) return;
    st.busy = true; st.tried = Date.now();
    const r = await g.cmd('members.list', {});
    st.busy = false;
    if (r.ok && r.data && Array.isArray(r.data.members)) { st.d = r.data; st.at = Date.now(); st.err = ''; st.none = false; }
    else if (r.http === 429) st.waitUntil = Date.now() + g.retryAfter(r, 20) * 1000;        // our own limit: the list just ages
    else { st.none = notInstalled(r) && !st.d; st.err = sayError(r) || g.errText(r); }
    render(true);
  }

  /* Approve and No: one tap, sent at once, no fresh sign-in. A missing date is said beside the button and nothing is sent. */
  async function decide(yes, id) {
    const a = ((st.d && st.d.applications) || []).find(x => String(x.id) === String(id)), op = yes ? 'members.approve' : 'members.refuse';
    if (!a || st.sending.has('app:' + a.id)) return;
    const args = {app_id: a.id};
    if (yes && !a.licence_expires) {
      const v = st.dates[a.id] || '', bad = checkDate(v, Date.now());
      if (bad) { st.said[a.id] = bad; render(); return; }
      args.licence_expires = v;
    }
    delete st.said[a.id]; st.sending.add('app:' + a.id); render();
    const r = await g.cmd(op, args);
    st.sending.delete('app:' + a.id);
    if (r.ok) {
      delete st.dates[a.id];
      if (st.d) st.d.applications = st.d.applications.filter(x => x.id !== a.id);         // the next list says the same
      g.flash('ok', yes ? a.call + ' is a member now. Their page goes on by itself.' : a.call + ' was told it is not possible.');
    } else {
      const t = sayError(r, op) || g.errText(r);
      st.said[a.id] = t; g.flash('bad', (yes ? 'Approve ' : 'No to ') + a.call + ': ' + t);
    }
    st.tried = 0; render(); load();
  }

  /* One tap, sent at once. The answer is shown as it is: done, saved for later, or can't tell. */
  async function now(op, args, what) {
    const key = op + ':' + (args.dmr_id || '');
    if (st.sending.has(key)) return;
    st.sending.add(key); render();
    const r = await g.cmd(op, args);
    st.sending.delete(key);
    if (r.ok) { const a = appliedText(what, (r.data || {}).applied); g.flash(a.lvl, a.text); }
    else {
      const maybe = r.http === 0 || r.http >= 500;
      g.flash('bad', (op === 'members.all_off' ? 'All members off: ' : 'Suspend: ') + (sayError(r) || g.errText(r)) +
        (maybe ? " We can't tell if it took effect. Press it again." + (op === 'members.all_off' ? ' If it still fails, use the off command in the runbook.' : '') : ''));
    }
    st.tried = 0; render(); load();
  }
  function write(op, args, done) {
    g.runWrite(op, args, {onOk: r => { done(r); st.tried = 0; load(); },
      onError: r => { const t = sayError(r, op); if (!t) return false; g.modalError(t); if (r.http >= 500 || r.http === 404) load(); return true; }});
  }
  function confirmBox(title, text, go, act, cls) {
    const o = g.openModal('<h3></h3><p></p>' + g.dlgButtons(go, act, cls), cls === 'danger' ? 'danger' : '');
    const t = o.querySelector('h3'), p = o.querySelector('p');
    if (t) t.textContent = title;
    if (p) p.textContent = text;
    return o;
  }

  // ---- a callsign let in ahead of time, and the link for a member who lost everything
  function expectGo() {
    const call = cleanCall(g.el('mem_call').value), until = g.el('mem_until').value, bad = checkCall(call) || checkDate(until, Date.now());
    if (bad) { g.modalError(bad); return; }
    const before = ((st.d && st.d.applications) || []).some(a => a.call === call);
    write('members.expect_add', {call: call, licence_expires: until, unblock: g.el('mem_unblock').checked},
      () => g.flash('ok', call + ' gets in by itself when they sign up, for the next 30 days.' + (before ? ' Somebody is already signing up with it. This is not for them.' : '')));
  }
  function expectDlg() {
    const o = g.openModal('<h3>Let a callsign in</h3>' +
      '<p class="sub">When this callsign signs up in the next 30 days, it gets in at once, without another check. The first person to type it gets it, so add it only for somebody who is about to sign up. It is not for anybody who is signing up with it already.</p>' +
      '<div class="frm"><label>Callsign<input id="mem_call" class="ucase" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" autofocus></label>' +
      '<label class="wide">Their license ends on<input id="mem_until" type="date"></label>' +
      '<label class="cb wide"><input type="checkbox" id="mem_unblock"> This person was removed before, and I want them back</label></div>' +
      g.dlgButtons('Add', 'memExpectGo'));
    return o;
  }
  function recoverGo() {
    const m = pend, until = g.el('mem_until').value, bad = checkDate(until, Date.now());
    if (!m) return;
    if (bad) { g.modalError(bad); return; }
    g.runWrite('members.invite', {call: m.call, dmr_id: m.dmr_id, kind: 'recover', licence_expires: until}, {
      onOk: r => { linkBox(m.call, (r.data || {}).link, (r.data || {}).expires); r.data = null; st.tried = 0; load(); },
      onError: r => {
        const lost = r.error.code === 'busy' || (r.error.detail && r.error.detail.code === 'no_answer');
        const t = lost ? 'The link may have been made, but it got lost on the way. Close this, cancel that link in the list if it is there, and make a new one.' : sayError(r);
        if (!t) return false;
        g.modalError(t); if (lost) { st.tried = 0; load(); }
        return true;
      }});
  }
  function linkBox(call, link, expires) {
    if (typeof link !== 'string' || !/^https:\/\/join\.holdenportal\.com\/#i=/.test(link)) {
      g.flash('bad', 'The server sent no usable link. Cancel that link in the list and make a new one.'); return;
    }
    const o = g.openModal('<h3></h3><p class="sub"></p><code class="secretval"></code><div class="btns" style="justify-content:flex-start"></div><div class="btns"></div>', 'secret', 'secret');
    const row = o.querySelectorAll('.btns');
    if (row.length < 2) { g.flash('bad', 'Another box is open, so the link could not be shown. Cancel that link in the list and make a new one.'); return; }
    const box = o.querySelector('code');
    o.querySelector('h3').textContent = 'Recovery link for ' + call;
    o.querySelector('p').textContent = 'This link is shown only now. It works once' + (expires ? ', until ' + g.dateTime(expires) : ', for 7 days') + '. Send it only to them.';
    box.textContent = link;
    const c = h('button', 'primary', 'Copy link'); c.type = 'button';
    c.addEventListener('click', () => g.copyText(link, c));
    row[0].appendChild(c);
    if (typeof navigator.share === 'function') {
      const s = h('button', '', 'Share…'); s.type = 'button';
      s.addEventListener('click', () => { navigator.share({text: link}).catch(() => {}); });
      row[0].appendChild(s);
    }
    const done = h('button', '', 'Done, I have it'); done.type = 'button';
    done.addEventListener('click', () => { box.textContent = ''; link = ''; o.remove(); });
    row[1].appendChild(done);
    c.focus();
  }

  // ---- drawing
  function hotspotRow(hs, old) {
    const s = hotspotState(hs, old), row = h('div', 'svc');
    const sfx = hs.login ? String(hs.login).slice(-2) : '?';
    put(row, h('span', 'led ' + s.led), h('span', '', 'Hotspot ' + sfx + (hs.system === 'wpsd' ? ' (WPSD)' : hs.system === 'pistar' ? ' (Pi-Star)' : '')),
      h('b', s.led === 'up' ? 'okt' : s.led === 'down' ? '' : 'sub', s.text + (s.led === 'up' && hs.since ? ' since ' + g.dateTime(hs.since) : '')));
    const heard = hs.last_heard ? 'last heard ' + g.dateTime(hs.last_heard) + (hs.last_tg ? ' on ' + tgNames([hs.last_tg]) : '') : 'not heard yet';
    row.appendChild(h('span', 'r', heard));
    const p = old ? '' : problemText(hs.problem);
    if (p) row.appendChild(h('span', 'warnt mem-why', p));
    return row;
  }
  function memberCard(m, old, fresh) {
    const c = h('div', 'dev' + (m.state === 'suspended' ? ' dis' : '')), hd = h('div', 'hd');
    put(hd, h('b', 'dn', m.call || '?'), h('span', 'sub', Array.isArray(m.dmr_ids) && m.dmr_ids.length > 1 ? 'DMR IDs ' + m.dmr_ids.join(', ') : 'DMR ID ' + (m.dmr_id || '?')),
      m.state === 'suspended' ? h('span', 'tag bad', 'suspended') : m.state === 'idle' ? h('span', 'tag dim', 'idle') : h('span', 'tag okt', 'member'),
      fresh ? h('span', 'tag pend', 'new') : null);
    c.appendChild(hd);
    const hs = Array.isArray(m.hotspots) ? m.hotspots : [];
    if (m.state === 'idle') c.appendChild(h('div', 'sub mem-l', 'Not used for a long time. They can turn it back on themselves.'));
    hs.forEach(x => c.appendChild(hotspotRow(x, old)));
    if (!hs.length) c.appendChild(h('div', 'sub mem-l', 'No hotspot yet'));
    else c.appendChild(h('div', 'sub mem-l', 'Talkgroups: ' + Array.from(new Set(hs.map(x => tgNames(x.tgs)))).join(' / ')));
    if (m.joined) c.appendChild(h('div', 'sub mem-l', 'Joined ' + g.dateTime(m.joined) + howJoined(m.how)));
    const li = licence(m.licence_expires, Date.now());
    c.appendChild(h('div', 'mem-l ' + (li.cls || 'sub'), li.text));
    const a = h('div', 'acts');
    if (m.state === 'suspended') a.appendChild(button('Let them back on', 'memResume', m.dmr_id, 'sm primary'));
    else a.appendChild(button(st.sending.has('members.suspend:' + m.dmr_id) ? 'Suspending…' : 'Suspend', 'memSuspend', m.dmr_id, 'danger', st.sending.has('members.suspend:' + m.dmr_id)));
    put(a, button('License date', 'memLicence', m.dmr_id, 'sm'), button('Recovery link', 'memRecover', m.dmr_id, 'sm'), button('Remove…', 'memRemove', m.dmr_id, 'sm'));
    c.appendChild(a);
    return c;
  }
  function waitingCard(a, old) {
    const c = h('div', 'dev'), busy = st.sending.has('app:' + a.id);
    c.appendChild(put(h('div', 'hd'), h('b', 'dn', a.call || '?'), h('span', 'sub', 'DMR ID ' + (a.dmr_id || '?')), h('span', 'tag pend', a.state === 'waiting' ? 'waiting' : 'signing up')));
    const waits = a.state === 'waiting', can = waits && a.free !== false;
    if (can) c.appendChild(h('div', 'mem-l', whyWaiting(a)));
    warnings(a, st.d && st.d.applications).forEach(t => { if (waits || !/^Nobody/.test(t)) c.appendChild(h('div', 'mem-l warnt', t)); });
    c.appendChild(h('div', 'mem-l sub', 'Since ' + g.dateTime(a.asked || a.at) + (a.licence_expires ? '. License until ' + a.licence_expires : '')));
    if (can && !a.licence_expires) {
      const i = h('input'); i.type = 'date'; i.id = 'mem_ad_' + a.id; i.value = st.dates[a.id] || '';
      i.addEventListener('focus', () => { st.picking = Date.now(); });
      i.addEventListener('input', () => { st.picking = Date.now(); st.dates[a.id] = i.value; });
      c.appendChild(put(h('label', 'mem-date', 'Their license ends on'), i));
    }
    if (st.said[a.id]) c.appendChild(h('div', 'mem-l badt', st.said[a.id]));
    c.appendChild(put(h('div', 'acts'), can ? button(busy ? 'Sending…' : 'Approve', 'memApprove', a.id, 'sm primary', busy || old) : null, button('No', 'memRefuse', a.id, 'sm', busy || old)));
    return c;
  }
  function panel(title, sub) {
    const p = h('div', 'panel'), t = h('h2', '', title);
    if (sub) { const s = h('span', 'sub', ' ' + sub); s.style.textTransform = 'none'; t.appendChild(s); }
    p.appendChild(t); return p;
  }
  /* quiet = nobody pressed anything, the list just came in */
  function render(quiet) {
    const box = g.el('tab-mem'); if (!box) return;
    const d = st.d, old = stale(), frag = document.createDocumentFragment();
    const apps = (d && d.applications) || [], waits = apps.filter(a => a.state === 'waiting');
    const n = d ? d.events.filter(e => e.kind === 'joined').length + d.requests.length + waits.filter(a => a.free !== false).length : 0;
    const cnt = g.el('memCnt'); if (cnt) cnt.textContent = n ? '(' + n + ')' : '';
    if (typeof TAB === 'string' && TAB !== 'members') return;

    if (st.none) frag.appendChild(h('div', 'banner info', "Members aren't set up on the server yet. Nothing here works until that is installed."));
    else if (st.err || (d && old)) frag.appendChild(h('div', 'banner warn', (d ? NO_REACH : "Can't reach the master, so there is no list to show.") + (st.err ? ' ' + st.err : '') + (d ? ' Last loaded ' + g.dateTime(st.at / 1000) + '.' : '')));
    else if (!d) frag.appendChild(h('div', 'banner unknown', 'Loading members…'));
    if (d && d.all_off) frag.appendChild(h('div', 'banner bad', (old ? 'When last loaded: all' : 'All') + ' members are off. The family is not affected.'));

    if (waits.length) {
      const w = panel('Wants to join', old ? '(may be out of date)' : '');
      waits.forEach(a => w.appendChild(waitingCard(a, old)));
      frag.appendChild(w);
    }

    // the off switch is always there, whatever the list says
    const sw = panel('Members on HOLDEN');
    if (d) {
      const m = masterLine(d);
      sw.appendChild(h('div', 'mem-l ' + (old ? 'dimt' : m.cls), old ? "We can't tell what the master is doing right now." : m.text));
      if (d.caps && d.caps.max) sw.appendChild(h('div', 'mem-l sub', d.caps.hotspots + ' of ' + d.caps.max + ' member hotspots in use'));
      sw.appendChild(h('div', 'mem-l', d.signups_open === true && !d.all_off ? 'Sign-ups are open at join.holdenportal.com.' :
        d.all_off ? 'Nobody new can sign up while all members are off. Recovery links still work.' : d.signups_open === false ? 'Nobody new can sign up. Recovery links still work.' : "We can't tell if sign-ups are open."));
      const hl = healthLine(d.home, Date.now());
      if (!old) sw.appendChild(h('div', 'mem-l ' + hl.cls, hl.text));
      const c = d.caps || {};
      if (c.joins_today) sw.appendChild(h('div', 'mem-l sub', c.joins_today + ' joined in the last 24 hours. After ' + (c.joins_day || 5) + ', new people wait for your tap.'));
      if (d.paused) sw.appendChild(put(h('div', 'warnbox'), h('div', '', "Member changes are stopped, because three in a row couldn't be confirmed. Suspend and All members off still work."), button('Take changes again', 'memUnpause', null, 'sm')));
    }
    const offB = st.sending.has('members.all_off:');
    const a = h('div', 'prow');
    put(a, button(offB ? 'Turning members off…' : 'All members off', 'memAllOff', null, 'stop big', offB),
      d && d.all_off ? button('Turn members back on', 'memAllOn', null, 'primary') : null,
      d && d.signups_open === true ? button('Close sign-ups', 'memSignups', '0', '') : null,
      d && d.signups_open === false ? button('Open sign-ups', 'memSignups', '1', '') : null);
    sw.appendChild(a);
    sw.appendChild(h('div', 'note', 'All members off works at once and never touches the family. Nobody new can sign up until you turn members back on.'));
    frag.appendChild(sw);

    if (d) {
      const rest = apps.filter(a => a.state !== 'waiting');
      if (rest.length) {
        const p = panel('Signing up now', old ? '(may be out of date)' : '');
        p.appendChild(h('div', 'mem-l sub', "They need nothing from you. Anyone could have typed these callsigns: the page is still checking. Tap No to stop one."));
        rest.forEach(a => p.appendChild(waitingCard(a, old)));
        frag.appendChild(p);
      }
      if (d.requests.length) {
        const p = panel('Messages from members');
        d.requests.forEach(q => put(p, put(h('div', 'dev'), put(h('div', 'hd'), h('b', '', q.call || '?'), h('span', 'sub', g.dateTime(q.at))),
          h('div', 'mem-text', q.text || ''), put(h('div', 'acts'), button('Done', 'memReqDone', q.id, 'sm')))));
        frag.appendChild(p);
      }
      const p = panel('Members', old ? '(may be out of date)' : '');
      const fresh = new Set(d.events.filter(e => e.kind === 'joined').map(e => e.call));
      d.members.forEach(m => p.appendChild(memberCard(m, old, fresh.has(m.call))));
      if (!d.members.length) p.appendChild(h('div', 'sub', old ? 'None when last loaded.' : 'No members yet.'));
      frag.appendChild(p);
      const x = panel('Let a callsign in', 'before they sign up');
      (d.expected || []).forEach(v => x.appendChild(put(h('div', 'svc'), h('b', '', v.call || '?'), h('span', 'sub', 'license until ' + (v.licence_expires || '?') + ' · on this list until ' + g.dateTime(v.expires)),
        put(h('span', 'r'), button('Remove', 'memUnexpect', v.call, 'sm')))));
      if (!(d.expected || []).length) x.appendChild(h('div', 'sub', 'No callsign is waiting to sign up.'));
      put(x, h('div', 'note', 'Not needed for most people: they sign up by themselves.'), put(h('div', 'prow'), button('Let a callsign in', 'memExpect', null, '')));
      frag.appendChild(x);
      if (d.invites.length) {
        const i = panel('Recovery links not used yet');
        d.invites.forEach(v => i.appendChild(put(h('div', 'svc'), h('b', '', v.call || '?'), h('span', 'sub', 'DMR ID ' + v.dmr_id + ' · until ' + g.dateTime(v.expires)),
          put(h('span', 'r'), button('Cancel', 'memInvCancel', v.id, 'sm')))));
        frag.appendChild(i);
      }
    }
    const f = document.activeElement, act = f && box.contains(f) ? [f.dataset.act, f.dataset.arg] : null;
    if (quiet && act && f.type === 'date' && Date.now() - st.picking < 60000) return;     // don't pull the date box away while he picks
    box.replaceChildren(frag);
    if (act && act[0]) { const n = Array.from(box.querySelectorAll('button[data-act="' + act[0] + '"]')).find(b => b.dataset.arg === act[1]); if (n) n.focus(); }
  }

  const told = (what) => r => { const a = appliedText(what, (r.data || {}).applied); g.flash(a.lvl, a.text); };
  const ref = (l, id) => ((l || []).find(x => String(x.id) === String(id)) || {}).id;
  let pend = null;
  Object.assign(ACT, {
    memAllOff: () => now('members.all_off', {}, 'All members off.'),
    memSuspend: id => { const m = find(id); if (m) now('members.suspend', {dmr_id: m.dmr_id}, m.call + ' is suspended.'); },
    memApprove: id => decide(true, id),
    memRefuse: id => decide(false, id),
    memExpect: () => expectDlg(),
    memExpectGo: () => expectGo(),
    memUnexpect: call => {
      pend = ((st.d && st.d.expected) || []).find(v => v.call === call);
      if (pend) confirmBox('Take ' + pend.call + ' off the list?', 'They can still sign up, but then they are checked like everybody else.', 'Take it off', 'memUnexpectGo');
    },
    memUnexpectGo: () => { const v = pend; if (v) write('members.expect_remove', {call: v.call}, () => g.flash('ok', v.call + ' is off the list.')); },
    memRecover: id => {
      pend = find(id); if (!pend) return;
      const o = confirmBox('Recovery link for ' + pend.call, 'For a member who lost both their phone and their recovery code. Call them on a number you already know before you send it. It replaces their sign-in and their code. Their hotspots keep working.', 'Make the link', 'memRecoverGo');
      const c = h('input'); c.type = 'date'; c.id = 'mem_until'; c.value = pend.licence_expires || '';
      const f = put(h('div', 'frm'), put(h('label', 'wide', 'Their license ends on'), c)), p = o.querySelector('p'); if (p) p.after(f);
    },
    memRecoverGo: () => recoverGo(),
    memLicence: id => {
      pend = find(id); if (!pend) return;
      const o = confirmBox('License date for ' + pend.call, 'The day their license ends. After it, they can listen but not talk. US renewals come in by themselves, but if you type an earlier date than now, it stays until you change it.', 'Save', 'memLicenceGo');
      const l = h('label', 'wide', 'License ends on'), c = h('input'); c.type = 'date'; c.id = 'mem_lic'; c.value = pend.licence_expires || '';
      const f = put(h('div', 'frm'), put(l, c)), p = o.querySelector('p'); if (p) p.after(f);
    },
    memLicenceGo: () => {
      const m = pend, v = g.el('mem_lic').value, bad = checkDate(v, Date.now());
      if (bad) { g.modalError(bad); return; }
      if (m) write('members.licence', {dmr_id: m.dmr_id, licence_expires: v}, told('License date for ' + m.call + '.'));
    },
    memResume: id => { pend = find(id); if (pend) confirmBox('Let ' + pend.call + ' back on?', 'Their hotspot can connect again and they can talk on HOLDEN 1.', 'Let them back on', 'memResumeGo'); },
    memResumeGo: () => { const m = pend; if (m) write('members.resume', {dmr_id: m.dmr_id}, told(m.call + ' is back on.')); },
    memRemove: id => {
      pend = find(id); if (!pend) return;
      const o = confirmBox('Remove ' + pend.call + '?', 'Their hotspots stop and their account is deleted. This can\'t be undone. To stop them for a while, use Suspend.', 'Remove', 'memRemoveGo', 'danger');
      const l = h('label', 'chk'), c = h('input'); c.type = 'checkbox'; c.id = 'mem_block'; c.checked = true;
      put(l, c, document.createTextNode(" Don't let them sign up again")); const p = o.querySelector('p'); if (p) p.after(l);
    },
    memRemoveGo: () => { const m = pend; if (m) write('members.remove', {dmr_id: m.dmr_id, block: g.el('mem_block').checked}, told(m.call + ' is removed.')); },
    memAllOn: () => confirmBox('Turn members back on?', 'Everyone who is not suspended can connect again.', 'Turn them on', 'memAllOnGo'),
    memAllOnGo: () => write('members.all_on', {}, told('Members are back on.')),
    memUnpause: () => confirmBox('Take member changes again?', "Do this once you know why the changes couldn't be confirmed.", 'Take changes again', 'memUnpauseGo'),
    memUnpauseGo: () => write('members.unpause', {}, () => g.flash('ok', 'Member changes work again.')),
    memSignups: v => {
      pend = v === '1';
      // only opening needs a fresh Google sign-in; the page's list of such ops is by name, so set it for this one press
      if (pend) REAUTH_OPS.add('members.signups'); else REAUTH_OPS.delete('members.signups');
      confirmBox(pend ? 'Open sign-ups?' : 'Close sign-ups?', pend ? 'Anybody with a license we can check can sign up at join.holdenportal.com.' : 'Nobody new can sign up until you open it again. Members who are on stay on, and recovery links still work.',
        pend ? 'Open' : 'Close them', 'memSignupsGo');
    },
    memSignupsGo: () => { const o = pend; write('members.signups', {open: o}, () => g.flash('ok', o ? 'Sign-ups are open.' : 'Sign-ups are closed.')); },
    memInvCancel: id => { pend = ref(st.d && st.d.invites, id); if (pend !== undefined) confirmBox('Cancel this link?', 'It stops working.', 'Cancel the link', 'memInvCancelGo'); },
    memInvCancelGo: () => write('members.invite_cancel', {invite_id: pend}, () => g.flash('ok', 'That link is cancelled.')),
    memReqDone: async id => {
      const q = ref(st.d && st.d.requests, id); if (q === undefined) return;
      const r = await g.cmd('members.request_done', {request_id: q});
      if (!r.ok) g.flash('bad', sayError(r) || g.errText(r));
      st.tried = 0; load();
    },
  });

  const css = document.createElement('style');
  css.textContent = '.mem-l{margin:5px 0 0;font-size:13px;line-height:1.5}.dimt{color:var(--dim)}.mem-text{margin-top:7px;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.mem-why{flex-basis:100%;font-size:13px}#tab-mem .warnbox button{margin-top:8px}#tab-mem .acts button,#tab-mem .svc button{min-height:40px}#tab-mem .prow button{min-height:44px}.mem-date{display:block;margin-top:8px;font-size:13px}.mem-date input{display:block;margin-top:4px;min-height:44px;font-size:16px}' +
    '@media (max-width:520px){.tabs{gap:3px;padding-left:8px;padding-right:8px}.tab{padding:9px 4px;font-size:12px;letter-spacing:0}#tab-mem .svc .r{margin-left:19px;width:100%}#tab-mem .prow button{width:100%}}';
  document.head.appendChild(css);

  g.HMM = Object.assign({}, pure, {show: () => { render(true); if (Date.now() - st.tried > 5000) load(); }, state: st});
  setInterval(() => {
    if (stopped || document.visibilityState === 'hidden' || !g.isOwner()) return;
    const age = Date.now() - st.tried, open = TAB === 'members';
    if (age > (open ? LIST_MS : BACK_MS)) load();
    else if (open && st.d && Date.now() - st.at > OLD_S * 1000 && !st.err) render();      // it went old without an answer
  }, 1000);
  if (TAB === 'members') render();
})(typeof window !== 'undefined' ? window : globalThis);
