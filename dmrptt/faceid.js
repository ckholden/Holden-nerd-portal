/* Holden DMR: Face ID lock for Christian's login (2026-12-14). Shared by /dmrptt/ (phone), /dmr/desktop/, bulletins
   and admin. The gateway decides everything; this file only shows the lock screen and runs the passkey prompts.
   - Every gw socket adds HoldenFaceID.param() (the 12 h session, "&fs=..."). No session -> gw sends {ev:"locked"}.
   - The Face ID steps run on a short "ops" socket (?fx=1), never the radio socket.
   - iOS only allows Face ID straight from a tap, so each step's challenge is fetched BEFORE the tap and kept fresh. */
(function () {
  'use strict';
  var WSS = 'wss://kj7dts-server.tail34c6a5.ts.net/ws';
  var K_FS = 'hdmr_fs', K_EXP = 'hdmr_fs_exp';
  var REFRESH_MS = 45000;

  function b64uToBuf(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer;
  }
  function bufToB64u(buf) {
    var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function sess() {
    try { var t = localStorage.getItem(K_FS), e = +localStorage.getItem(K_EXP) || 0;
      return (t && e > Date.now() / 1000 + 30) ? t : ''; } catch (e) { return ''; }
  }
  function store(fs, exp) { try { localStorage.setItem(K_FS, fs); localStorage.setItem(K_EXP, String(exp || 0)); } catch (e) {} }
  function clear() { try { localStorage.removeItem(K_FS); localStorage.removeItem(K_EXP); } catch (e) {} }
  function param() { var s = sess(); return s ? '&fs=' + encodeURIComponent(s) : ''; }
  function devLabel() {
    var u = navigator.userAgent || '';
    if (/iPhone/.test(u)) return 'iPhone'; if (/iPad|Macintosh.*Mobile/.test(u)) return 'iPad';
    if (/Android/.test(u)) return 'Android'; if (/Electron/.test(u)) return 'PC app'; if (/Windows/.test(u)) return 'PC';
    if (/Mac/.test(u)) return 'Mac'; return 'device';
  }
  function supported() { return !!(window.PublicKeyCredential && navigator.credentials); }

  /* ---- the ops socket: one request at a time, replies matched by op ---- */
  function Ops(getTok) { this.getTok = getTok; this.ws = null; this.wait = null; this.hello = null; }
  Ops.prototype.open = function () {
    var self = this;
    if (self.ws && self.ws.readyState === 1) return Promise.resolve(self.hello);
    return Promise.resolve(self.getTok()).then(function (tok) {
      return new Promise(function (res, rej) {
        var ws = self.ws = new WebSocket(WSS + '?token=' + encodeURIComponent(tok) + '&fx=1' + param());
        var t = setTimeout(function () { rej(new Error('The server did not answer.')); try { ws.close(); } catch (e) {} }, 10000);
        ws.onmessage = function (ev) {
          var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
          if (m.ev !== 'fx') return;
          if (m.op === 'hello') { clearTimeout(t); self.hello = m; if (m.ok === false) rej(new Error(m.error || 'Face ID is unavailable.')); else res(m); return; }
          var w = self.wait; if (w && w.op === m.op) { self.wait = null; m.ok ? w.res(m) : w.rej(new Error(m.error || 'Refused.')); }
        };
        ws.onclose = function () { clearTimeout(t); var w = self.wait; self.wait = null; if (w) w.rej(new Error('Connection lost. Try again.')); rej(new Error('Connection lost.')); };
      });
    });
  };
  Ops.prototype.req = function (op, extra) {
    var self = this;
    return self.open().then(function () {
      if (self.wait) { var e = new Error('superseded'); e.quiet = true; self.wait.rej(e); }
      return new Promise(function (res, rej) {
        self.wait = { op: op, res: res, rej: rej };
        var o = { cmd: 'faceid', op: op }; for (var k in (extra || {})) o[k] = extra[k];
        self.ws.send(JSON.stringify(o));
      });
    });
  };
  Ops.prototype.close = function () { try { this.ws && this.ws.close(); } catch (e) {} this.ws = null; };

  function createOpts(c) {
    return { publicKey: {
      challenge: b64uToBuf(c.challenge), rp: { id: c.rpId, name: 'Holden DMR' },
      user: { id: b64uToBuf(c.userId), name: 'KJ7DTS', displayName: 'Holden DMR (KJ7DTS)' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      excludeCredentials: (c.exclude || []).map(function (id) { return { type: 'public-key', id: b64uToBuf(id) }; }),
      attestation: 'none', timeout: 60000 } };
  }
  function getOpts(c) {
    return { publicKey: { challenge: b64uToBuf(c.challenge), rpId: c.rpId, userVerification: 'required', timeout: 60000,
      allowCredentials: (c.allow || []).map(function (id) { return { type: 'public-key', id: b64uToBuf(id) }; }) } };
  }
  function assertionBody(a) {
    return { id: bufToB64u(a.rawId), clientDataJSON: bufToB64u(a.response.clientDataJSON),
             authenticatorData: bufToB64u(a.response.authenticatorData), signature: bufToB64u(a.response.signature) };
  }
  function regBody(r) {
    return { clientDataJSON: bufToB64u(r.response.clientDataJSON), attestationObject: bufToB64u(r.response.attestationObject) };
  }
  function niceErr(e) {
    var n = e && e.name;
    if (n === 'NotAllowedError') return 'Face ID was cancelled or timed out. Tap to try again.';
    if (n === 'InvalidStateError') return 'This device is already set up. Use Unlock instead.';
    if (n === 'SecurityError') return 'This page cannot use Face ID here.';
    return (e && e.message) || 'Something went wrong. Try again.';
  }

  /* ---- the screen ---- */
  var box = null;
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  var BTN = 'display:block;width:100%;margin:10px 0 0;padding:14px;font:600 17px system-ui,sans-serif;border:0;border-radius:10px;background:#2f7de1;color:#fff;cursor:pointer';
  var LINK = 'display:block;width:100%;margin:12px 0 0;padding:8px;font:15px system-ui,sans-serif;border:0;background:none;color:#9cc4ff;cursor:pointer;text-decoration:underline';
  function shell(title) {
    hide();
    box = el('div', 'position:fixed;inset:0;z-index:2147483000;background:rgba(5,10,20,.92);display:flex;align-items:center;justify-content:center;padding:20px;font:16px system-ui,sans-serif;color:#eef');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
    var card = el('div', 'background:#16213a;border:1px solid #33456b;border-radius:14px;max-width:360px;width:100%;padding:22px;box-shadow:0 8px 40px #000');
    card.appendChild(el('div', 'font:700 20px system-ui,sans-serif;margin-bottom:8px', title));
    var msg = el('div', 'line-height:1.4;color:#cfd8ea'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    card.appendChild(msg); box.appendChild(card); document.body.appendChild(box);
    return { card: card, msg: msg };
  }
  function hide() { if (box && box._stop) box._stop(); if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
  /* keeps one prefetched challenge fresh; fn() -> promise of the begin reply */
  function keeper(fn, onErr) {
    var k = { c: null, at: 0, dead: false, t: null };
    function run() { if (k.dead) return; fn().then(function (c) { k.c = c; k.at = Date.now(); if (k.onReady) k.onReady(c); }, function (e) { if (e && e.quiet) return; k.c = null; onErr && onErr(e); }); }
    k.refresh = function () { k.c = null; run(); };
    k.take = function () { var c = (k.c && Date.now() - k.at < 55000) ? k.c : null; k.c = null; if (!c) run(); return c; };   /* a used challenge is replaced by refresh() after a failure */
    k.stop = function () { k.dead = true; clearInterval(k.t); };
    run(); k.t = setInterval(run, REFRESH_MS);
    return k;
  }

  /* Locked: unlock, first setup, or set up this device with a pairing code. onUnlocked() reconnects the radio. */
  function onLocked(getTok, onUnlocked, info) {
    clear();
    if (box && box._kind === 'lock') return;
    var s = shell('Face ID needed');
    box._kind = 'lock';
    if (!supported()) { s.msg.textContent = 'This browser cannot use Face ID or Windows Hello, so the radio stays locked here.'; return; }
    var ops = new Ops(getTok), keepers = [];
    box._stop = function () { keepers.forEach(function (k) { k.stop(); }); ops.close(); };
    s.msg.textContent = 'Getting ready…';
    function done(r) { store(r.fs, r.exp); hide(); onUnlocked && onUnlocked(); }
    ops.open().then(function (h) {
      if (h.bad) { s.msg.textContent = 'Face ID is not working on the server right now. Ask Radio Expert or SERVER to check it.'; return; }
      s.msg.textContent = h.enrolled ? 'To use the radio as KJ7DTS, unlock with Face ID. It stays unlocked for 12 hours.'
                                     : 'Set up Face ID to use the radio as KJ7DTS. It stays unlocked for 12 hours each time.';
      if (h.enrolled) {
        var bu = el('button', BTN, 'Unlock with Face ID'); bu.disabled = true; s.card.appendChild(bu);
        var kl = keeper(function () { return ops.req('login_begin'); }, function (e) { s.msg.textContent = niceErr(e); });
        kl.onReady = function () { bu.disabled = false; }; keepers.push(kl);
        bu.onclick = function () {
          var c = kl.take(); if (!c) { s.msg.textContent = 'One moment, then tap again.'; return; }
          navigator.credentials.get(getOpts(c)).then(function (a) {
            s.msg.textContent = 'Checking…';
            return ops.req('login_finish', { a: assertionBody(a), label: devLabel() });
          }).then(done, function (e) { s.msg.textContent = niceErr(e); kl.refresh(); });
        };
      }
      if (h.can_enroll) {
        var be = el('button', BTN, 'Set up Face ID'); be.disabled = true; s.card.appendChild(be);
        var ke = keeper(function () { return ops.req('register_begin', {}); }, function (e) { s.msg.textContent = niceErr(e); });
        ke.onReady = function () { be.disabled = false; }; keepers.push(ke);
        be.onclick = function () {
          var c = ke.take(); if (!c) { s.msg.textContent = 'One moment, then tap again.'; return; }
          navigator.credentials.create(createOpts(c)).then(function (r) {
            s.msg.textContent = 'Saving…';
            return ops.req('register_finish', { a: regBody(r), label: devLabel() });
          }).then(done, function (e) { s.msg.textContent = niceErr(e); ke.refresh(); });
        };
      } else {
        var lk = el('button', LINK, h.enrolled ? 'Set up Face ID on this device instead' : 'Set up this device with a code'); s.card.appendChild(lk);
        lk.onclick = function () { lk.style.display = 'none'; pairForm(s, ops, keepers, done); };
        if (!h.enrolled) lk.onclick();
      }
    }, function (e) { s.msg.textContent = niceErr(e) + ' Close and reopen the app to try again.'; });
  }

  function pairForm(s, ops, keepers, done) {
    var p = el('div', 'margin-top:14px;color:#cfd8ea;line-height:1.4',
      'On a device that is already unlocked, open "Face ID: add a device" and enter the 6-digit code it shows here.');
    var inp = el('input', 'display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:12px;font:600 24px ui-monospace,monospace;letter-spacing:6px;text-align:center;border-radius:10px;border:1px solid #445;background:#0d1526;color:#fff');
    inp.inputMode = 'numeric'; inp.maxLength = 6; inp.autocomplete = 'one-time-code'; inp.setAttribute('aria-label', 'Pairing code');
    var ok = el('button', BTN, 'Check code');
    s.card.appendChild(p); s.card.appendChild(inp); s.card.appendChild(ok);
    var code = '', kr = null;
    ok.onclick = function () {
      if (kr) {                                       /* second tap: the challenge is ready, so Face ID opens from this tap */
        var c = kr.take(); if (!c) { s.msg.textContent = 'One moment, then tap again.'; return; }
        navigator.credentials.create(createOpts(c)).then(function (r) {
          s.msg.textContent = 'Saving…';
          return ops.req('register_finish', { a: regBody(r), pair: code, label: devLabel() });
        }).then(done, function (e) { s.msg.textContent = niceErr(e); kr.refresh(); });
        return;
      }
      code = (inp.value || '').replace(/\D/g, '');
      if (code.length !== 6) { s.msg.textContent = 'The code is 6 digits.'; return; }
      ok.disabled = true; s.msg.textContent = 'Checking the code…';
      kr = keeper(function () { return ops.req('register_begin', { pair: code }); },
                  function (e) { s.msg.textContent = niceErr(e); ok.disabled = false; ok.textContent = 'Check code'; if (kr) kr.stop(); kr = null; });
      kr.onReady = function () { ok.disabled = false; ok.textContent = 'Set up Face ID on this device'; s.msg.textContent = 'Code accepted. Tap to set up Face ID.'; };
      keepers.push(kr);
    };
  }

  /* Radio held a call that came from the app: approve it with a fresh Face ID. */
  function onDialAuth(getTok, pending) {
    var p = (pending || [])[0]; if (!p) return;
    if (box && box._kind === 'dial' && box._id === p.id) return;
    if (!supported() || !sess()) return;
    var s = shell('Approve the call');
    box._kind = 'dial'; box._id = p.id;
    s.msg.textContent = 'Radio was asked to call ' + p.label + ' from this app. Approve with Face ID, then ask Radio again within 2 minutes.';
    var b = el('button', BTN, 'Approve with Face ID'); b.disabled = true; s.card.appendChild(b);
    var no = el('button', LINK, 'Not me: leave it'); s.card.appendChild(no);
    var ops = new Ops(getTok);
    var k = keeper(function () { return ops.req('dial_begin', { id: p.id }); }, function (e) { s.msg.textContent = niceErr(e); });
    k.onReady = function () { b.disabled = false; };
    box._stop = function () { k.stop(); ops.close(); };
    no.onclick = hide;
    b.onclick = function () {
      var c = k.take(); if (!c) { s.msg.textContent = 'One moment, then tap again.'; return; }
      navigator.credentials.get(getOpts(c)).then(function (a) {
        s.msg.textContent = 'Checking…';
        return ops.req('dial_finish', { id: p.id, a: assertionBody(a) });
      }).then(function () {
        k.stop(); b.style.display = 'none'; no.textContent = 'Close';
        s.msg.textContent = 'Approved. Now ask Radio again: "Radio, call ' + p.label + '". The approval lasts 2 minutes and works once.';
      }, function (e) { s.msg.textContent = niceErr(e); k.refresh(); });
    };
  }

  /* On an unlocked device: a fresh Face ID makes a 6-digit code that lets one more device set up Face ID. */
  function openPair(getTok) {
    if (!sess()) { onLocked(getTok, null, {}); return; }
    var s = shell('Add a device');
    s.msg.textContent = 'Face ID here makes a 6-digit code. Type it on the new device\'s lock screen within 5 minutes.';
    var b = el('button', BTN, 'Make a code with Face ID'); b.disabled = true; s.card.appendChild(b);
    var cl = el('button', LINK, 'Close'); s.card.appendChild(cl); cl.onclick = hide;
    var ops = new Ops(getTok);
    var k = keeper(function () { return ops.req('pair_begin'); }, function (e) { s.msg.textContent = niceErr(e); });
    k.onReady = function () { b.disabled = false; };
    box._stop = function () { k.stop(); ops.close(); };
    b.onclick = function () {
      var c = k.take(); if (!c) { s.msg.textContent = 'One moment, then tap again.'; return; }
      navigator.credentials.get(getOpts(c)).then(function (a) { return ops.req('pair_finish', { a: assertionBody(a) }); })
        .then(function (r) {
          k.stop(); b.style.display = 'none';
          s.msg.textContent = 'Code for the new device (5 minutes, works once):';
          s.card.insertBefore(el('div', 'font:700 40px ui-monospace,monospace;letter-spacing:8px;text-align:center;margin:14px 0;color:#fff', r.code), cl);
        }, function (e) { s.msg.textContent = niceErr(e); k.refresh(); });
    };
  }

  window.HoldenFaceID = { param: param, session: sess, clear: clear, onLocked: onLocked, onDialAuth: onDialAuth,
                          openPair: openPair, hide: hide, supported: supported };
})();
