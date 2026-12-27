/* The Corbett link switch, for the phone page (dmrptt/index.html) and the PC app (dmr/desktop/corbett.js): what the server says,
   in words, and the only thing the app may ask for, on or off. The two pages only draw what view() says.
   Server frames: hello.corbett, {ev:'corbett',corbett:C|null}, {ev:'corbettack',ok,reason,corbett:C}. Sent: {cmd:'corbett',on:true|false},
   and only from a tap. C = {v:1,on,st:'off'|'linking'|'on'|'noresp',open,seen,flag,locked,target,left_s}.
   No corbett field (every other account, and an older server) = nothing shown, no timer, nothing sent.
   ON is shown only when the server says so. A tap means ON only when the switch is known to be off and the link is down; at any
   other moment it means OFF, so an OFF is always one tap away while the server can be reached. An ON without an answer stays in
   doubt through every later tap and time-out, until the server says something. */
(function (root) {
  'use strict';
  var NOANS = 'No answer from the server. ', NOTOFF = 'The server did not turn it off. ', WAIT_MS = 5000, ERR_MS = 8000, AGAIN_MS = 1000;
  function ok(c) { return !!c && typeof c === 'object' && c.v === 1 && typeof c.on === 'boolean' && ['off', 'linking', 'on', 'noresp'].indexOf(c.st) >= 0; }
  function left(s) {
    if (!(s >= 60)) return 'less than 1 min left';
    var n = Math.ceil(s / 60), h = Math.floor(n / 60), m = n % 60;
    return (h ? h + ' h' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : '') + ' left';
  }
  function closing(c) { return !c.on && (c.st === 'linking' || c.st === 'on' || c.seen === true); }
  /* pure: a server state in words. secs = seconds since it arrived. chip = the short one, lamp = off | rdy | wait | ok | warn */
  function words(c, secs) {
    var r = { name: c.target === 2002 ? 'Echo test (node 2002)' : 'Corbett link', chip: '', line: '', left: '', lamp: 'off' };
    function say(chip, lamp, line) { r.chip = chip; r.lamp = lamp; r.line = line || chip; return r; }
    if (c.st === 'noresp') return say('Not responding', 'warn', 'Not responding. The switch is ' + (c.on ? 'on.' : 'off.'));
    if (c.locked) return say('Locked', 'warn', 'Locked, needs a look');
    if (closing(c)) return say('Closing', 'warn', 'Off, closing the link\u2026');
    if (!c.on) return say('Off', 'off');
    if (c.flag === false) return say('Not allowed yet', 'warn', 'On, but the server does not allow connecting yet');
    if (c.st === 'linking') return say('Connecting', 'wait', 'Connecting, wait');
    if (c.st === 'on') {
      if (!c.open) return say('Wait', 'wait', 'Connected, wait');
      if (c.left_s > 0) r.left = ', ' + left(c.left_s - (secs || 0)); return say('Connected', 'ok', 'Connected, go ahead');
    }
    if (c.seen === false) return say('Starting', 'wait', 'On, not ready yet');
    return say('Ready', 'rdy', 'Ready. Key up on CORBETT to connect');
  }
  /* page = { up(): is the socket open, send(o), draw(view or null) } */
  function make(page) {
    /* doubt = why it may be on although the last state said off, or ''. onOut, offOut = an ON, an OFF that the server has not answered */
    var c = null, at = 0, want = null, doubt = '', onOut = false, offOut = false, err = '', tapAt = -1e9, waitT = 0, errT = 0, tick = 0;
    function view() {
      if (!c) return null;
      var up = !!page.up(), v = words(c, (Date.now() - at) / 1000), maybe = want === true || !!doubt;
      v.on = c.on; v.label = c.on ? 'ON' : 'OFF';
      v.tap = up ? !(want !== null || doubt || c.on || closing(c)) : null;      // what a tap sends now; null = no tap
      function say(chip, lamp, line) { v.chip = chip; v.lamp = lamp; v.line = line; v.left = ''; }
      if (!up) say('No connection', 'warn', 'No connection to the server. ' + (maybe ? 'It may be on.' : 'It was ' + (c.on ? 'on.' : 'off.')));
      else if (want !== null) { say(want ? 'Turning on' : 'Turning off', 'wait', want ? 'Turning on\u2026' : 'Turning off\u2026'); if (want) v.label = 'Cancel'; }
      else if (doubt) { say('May be on', 'warn', err || doubt + 'It may be on.'); v.label = 'Turn off'; }
      else if (err) { v.line = err; v.lamp = 'warn'; v.left = ''; }
      return v;
    }
    function draw() { page.draw(view()); }
    function settle(text) {
      clearTimeout(waitT); clearTimeout(errT); want = null; doubt = ''; err = text || '';
      if (err) errT = setTimeout(function () { err = ''; draw(); }, ERR_MS);
    }
    function state(x) {
      c = ok(x) ? x : null; at = Date.now();
      if (c && !tick) tick = setInterval(draw, 1000);
      if (!c) { settle(); onOut = offOut = false; clearInterval(tick); tick = 0; }
    }
    return {
      view: view, draw: draw,
      hello: function (x) { if (!c && !ok(x)) return; settle(); onOut = offOut = false; state(x); draw(); },      // a new connection: only what the server says now counts
      frame: function (m) {
        if (m.ev === 'corbettack') {
          if (!c) return;
          if (ok(m.corbett)) state(m.corbett);
          var yes = m.ok === true, why = String(m.reason || 'The server refused.').slice(0, 120);
          var toOn = yes ? c.on : onOut && !c.on && !/^The OFF /.test(why);      // the answer to the ON; the server always answers that one first
          if (toOn && offOut) { onOut = false; if (c.on) doubt = ''; }      // it says nothing about the OFF sent after it
          else {
            settle(yes ? '' : 'Not changed. ' + why); onOut = offOut = false;
            if (!yes && !toOn && !c.on) doubt = NOTOFF;      // an OFF that was refused: it is not known to be off
          }
        } else {
          state(m.corbett); doubt = '';
          if (c && c.on === want) settle();
        }
        draw();
      },
      tap: function () {
        var v = view(), now = Date.now(); if (!v || v.tap === null) return;
        if (v.tap && now - tapAt < AGAIN_MS) return;      // the second half of a double tap on OFF must not turn it on again
        var before = want === true ? NOANS : doubt;      // an ON that nobody has answered yet
        tapAt = now; settle(); want = v.tap; doubt = before; if (want) { onOut = true; offOut = false; } else offOut = true;
        page.send({ cmd: 'corbett', on: want });
        waitT = setTimeout(function () { var d = want || doubt ? NOANS : ''; settle(d ? '' : NOANS + 'Try again.'); doubt = d; draw(); }, WAIT_MS);
        draw();
      },
      off: function () { state(null); draw(); }      // signed off
    };
  }
  root.HoldenCorbett = { ok: ok, left: left, words: words, make: make };
})(typeof window !== 'undefined' ? window : globalThis);
