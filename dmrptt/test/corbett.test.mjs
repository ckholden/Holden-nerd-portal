// The Corbett link switch: the words for every server state, what is sent and when, and what a tap means.   node dmrptt/test/corbett.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs';
/* a clock of our own: the module takes its timers and the time from the global names */
let now = 1e6, seq = 0, jobs = []; const realNow = Date.now;
Date.now = () => now;
globalThis.setTimeout = (f, ms) => { jobs.push({ id: ++seq, at: now + ms, f }); return seq; }; globalThis.setInterval = (f, ms) => { jobs.push({ id: ++seq, at: now + ms, f, ms }); return seq; };
globalThis.clearTimeout = globalThis.clearInterval = id => { jobs = jobs.filter(j => j.id !== id); };
const pass = ms => { const end = now + ms; for (;;) { const j = jobs.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!j) break; now = j.at; if (j.ms) j.at += j.ms; else jobs = jobs.filter(x => x !== j); j.f(); } now = end; };
await import('../corbett.js'); const H = globalThis.HoldenCorbett;
const C = o => ({ v: 1, on: false, st: 'off', open: false, seen: false, flag: true, locked: null, target: 27584, left_s: 0, ...o }), ON = o => C({ on: true, seen: true, ...o });
let n = 0; const it = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };
const say = (c, secs) => { const w = H.words(c, secs); return [w.chip, w.line + w.left, w.lamp]; };

it('the words', () => {
  for (const [c, want] of [
    [C(), ['Off', 'Off', 'off']],
    [ON(), ['Ready', 'Ready. Key up on CORBETT to connect', 'rdy']],
    [ON({ seen: false }), ['Starting', 'On, not ready yet', 'wait']],
    [ON({ st: 'linking' }), ['Connecting', 'Connecting, wait', 'wait']],
    [ON({ st: 'on', left_s: 900 }), ['Wait', 'Connected, wait', 'wait']],
    [ON({ st: 'on', open: true, left_s: 900 }), ['Connected', 'Connected, go ahead, 15 min left', 'ok']],
    [ON({ locked: 'two links' }), ['Locked', 'Locked, needs a look', 'warn']],
    [C({ locked: 'two links' }), ['Locked', 'Locked, needs a look', 'warn']],
    [ON({ flag: false }), ['Not allowed yet', 'On, but the server does not allow connecting yet', 'warn']],
    [ON({ st: 'noresp', seen: false, flag: false }), ['Not responding', 'Not responding. The switch is on.', 'warn']],
    [C({ st: 'noresp', flag: false }), ['Not responding', 'Not responding. The switch is off.', 'warn']],
    [C({ st: 'on' }), ['Closing', 'Off, closing the link\u2026', 'warn']], [C({ st: 'linking' }), ['Closing', 'Off, closing the link\u2026', 'warn']], [C({ seen: true }), ['Closing', 'Off, closing the link\u2026', 'warn']],
  ]) assert.deepEqual(say(c), want);
  assert.equal(H.words(C()).name, 'Corbett link'); assert.equal(H.words(C({ target: 2002 })).name, 'Echo test (node 2002)'); assert.equal(H.words(C({ target: null })).name, 'Corbett link');
});
it('"go ahead" and "Ready" only when it is so', () => {
  for (const on of [true, false]) for (const st of ['off', 'linking', 'on', 'noresp']) for (const open of [true, false]) for (const seen of [true, false]) for (const flag of [true, false]) for (const locked of [null, 'x']) {
    const w = H.words(C({ on, st, open, seen, flag, locked })), all = JSON.stringify([on, st, open, seen, flag, locked]);
    if (/go ahead/.test(w.line)) assert.ok(on && st === 'on' && open && flag && !locked, all);
    if (w.chip === 'Ready') assert.ok(on && st === 'off' && seen && flag && !locked, all);
    if (w.chip === 'Off') assert.ok(!on && st === 'off' && !seen && !locked, all); }
});
it('the time left counts down', () => {
  assert.equal(H.left(14400), '4 h left'); assert.equal(H.left(3660), '1 h 1 min left'); assert.equal(H.left(61), '2 min left'); assert.equal(H.left(60), '1 min left'); for (const s of [59, 0, -5, NaN]) assert.equal(H.left(s), 'less than 1 min left');
  assert.match(say(ON({ st: 'on', open: true, left_s: 900 }), 301)[1], /10 min left/);
});
it('only a proper state counts', () => { for (const x of [undefined, null, 0, 'on', [], {}, C({ v: 2 }), C({ on: 1 }), C({ st: 'maybe' })]) assert.equal(H.ok(x), false); assert.equal(H.ok(C()), true); });

const make = () => { jobs = []; const p = { open: true, sent: [], seen: undefined, draws: 0 }; p.k = H.make({ up: () => p.open, send: o => { if (p.open) p.sent.push(o.on); assert.equal(o.cmd, 'corbett'); }, draw: v => { p.seen = v; p.draws++; } });
  p.ack = (ok, c, reason) => p.k.frame({ ev: 'corbettack', ok, reason: reason || '', corbett: c }); p.push = c => p.k.frame({ ev: 'corbett', corbett: c }); return p; };

it('no corbett field: nothing drawn, no timer, nothing sent, whatever comes', () => { const p = make();
  p.k.hello(undefined); p.k.hello(null); p.k.tap(); p.ack(true, C({ on: true })); p.ack(false, undefined, 'no'); pass(20000); assert.deepEqual([p.draws, p.sent.length, jobs.length, p.k.view()], [0, 0, 0, null]); });
it('the field goes away: hidden again, no timer', () => { for (const go of [p => p.k.hello(undefined), p => p.push(null), p => p.push(C({ v: 9 })), p => p.k.off()]) { const p = make(); p.k.hello(ON()); p.k.tap(); go(p); assert.equal(p.seen, null); assert.equal(jobs.length, 0); p.k.tap(); assert.equal(p.sent.length, 1); } });
it('ON: shown only when the server says so', () => { const p = make(); p.k.hello(C()); assert.deepEqual([p.seen.label, p.seen.on, p.seen.tap], ['OFF', false, true]);
  p.k.tap(); assert.deepEqual(p.sent, [true]); assert.deepEqual([p.seen.on, p.seen.line, p.seen.label], [false, 'Turning on\u2026', 'Cancel']); p.push(C()); assert.equal(p.seen.on, false);
  p.ack(true, C({ on: true })); assert.deepEqual([p.seen.on, p.seen.label, p.seen.line], [true, 'ON', 'On, not ready yet']); p.push(ON()); assert.equal(p.seen.chip, 'Ready'); });
it('a refusal: still off, says why, then goes back to the state', () => { const p = make(); p.k.hello(C()); p.k.tap(); p.ack(false, C(), "The server's disk is full."); assert.deepEqual([p.seen.on, p.seen.line], [false, "Not changed. The server's disk is full."]); pass(9000); assert.equal(p.seen.line, 'Off'); });
it('OFF while it is turning on', () => { const p = make(); p.k.hello(C()); p.k.tap(); pass(100); p.k.tap(); assert.deepEqual(p.sent, [true, false]);
  p.ack(false, C(), 'It was switched off at the same moment.'); assert.equal(p.seen.line, 'Turning off\u2026'); p.ack(true, C()); assert.deepEqual([p.seen.line, p.seen.on, p.seen.label], ['Off', false, 'OFF']); });
it('OFF while it is turning on, and the ON was done first', () => { const p = make(); p.k.hello(C()); p.k.tap(); p.k.tap(); p.ack(true, C({ on: true })); assert.equal(p.seen.line, 'Turning off\u2026'); p.push(ON()); assert.equal(p.seen.line, 'Turning off\u2026'); p.ack(true, C({ seen: true })); assert.equal(p.seen.line, 'Off, closing the link\u2026'); p.push(C()); assert.equal(p.seen.line, 'Off'); });
it('one tap is an OFF in every state but a finished off', () => { for (const on of [true, false]) for (const st of ['off', 'linking', 'on', 'noresp']) for (const seen of [true, false]) for (const locked of [null, 'x']) for (const flag of [true, false]) { const p = make(); p.k.hello(C({ on, st, seen, locked, flag })); p.k.tap(); assert.deepEqual(p.sent, [!on && !seen && (st === 'off' || st === 'noresp')], JSON.stringify([on, st, seen])); } });
it('an OFF can be sent again while the first one is on its way', () => { const p = make(); p.k.hello(ON({ st: 'linking' })); p.k.tap(); p.k.tap(); assert.deepEqual(p.sent, [false, false]); });
it('a double tap on ON does not turn it on again', () => { const p = make(); p.k.hello(ON()); p.k.tap(); p.ack(true, C()); pass(150); p.k.tap(); assert.deepEqual(p.sent, [false]); pass(1000); p.k.tap(); assert.deepEqual(p.sent, [false, true]); });
it('no answer to an ON: it may be on, and the next tap is an OFF', () => { const p = make(); p.k.hello(C()); p.k.tap(); pass(5100); assert.deepEqual([p.seen.line, p.seen.label, p.seen.on], ['No answer from the server. It may be on.', 'Turn off', false]); pass(60000); assert.match(p.seen.line, /may be on/); p.k.tap(); assert.deepEqual(p.sent, [true, false]); p.ack(true, C()); assert.equal(p.seen.line, 'Off'); });
it('no answer to an OFF: still ON, and it can be tried again', () => { const p = make(); p.k.hello(ON()); p.k.tap(); pass(5100); assert.deepEqual([p.seen.line, p.seen.on], ['No answer from the server. Try again.', true]); p.k.tap(); assert.deepEqual(p.sent, [false, false]); });
it('no connection: says so, nothing is sent, nothing is sent later either', () => { const p = make(); p.k.hello(ON()); p.open = false; pass(1100); assert.deepEqual([p.seen.line, p.seen.tap, p.seen.chip], ['No connection to the server. It was on.', null, 'No connection']); p.k.tap(); p.open = true; p.k.hello(C()); pass(60000); assert.deepEqual([p.sent.length, p.seen.line], [0, 'Off']); });
it('the connection is lost while it turns on: not sent again', () => { const p = make(); p.k.hello(C()); p.k.tap(); p.open = false; pass(1100); assert.equal(p.seen.line, 'No connection to the server. It may be on.'); pass(20000); assert.match(p.seen.line, /may be on/); p.open = true; p.k.hello(C()); pass(60000); assert.deepEqual([p.sent, p.seen.line, p.seen.label], [[true], 'Off', 'OFF']); });
it('another device switches it', () => { const p = make(); p.k.hello(C()); p.push(ON({ st: 'on', open: true, left_s: 120 })); assert.match(p.seen.line + p.seen.left, /go ahead, 2 min left/); pass(61000); assert.match(p.seen.left, /less than 1 min|1 min/); p.push(C()); assert.equal(p.seen.line, 'Off'); assert.equal(p.sent.length, 0); });

it('only a tap sends it, in one place', () => { const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), count = (s, re) => (s.match(re) || []).length, core = read('corbett.js');
  assert.equal(count(core, /page\.send\(/g), 1); assert.ok(core.indexOf('page.send(') > core.indexOf('tap: function')); for (const f of ['index.html', '../dmr/desktop/index.html', '../dmr/desktop/corbett.js']) assert.equal(count(read(f), /cmd: ?'corbett'/g), 0, f);
  assert.equal(count(read('index.html'), /corb\.tap\(/g), 1); assert.equal(count(read('../dmr/desktop/corbett.js'), /link\.tap\(/g), 1); for (const f of ['corbett.js', '../dmr/desktop/corbett.js']) assert.ok(!/localStorage|sessionStorage|fetch\(|WebSocket/.test(read(f)), f + ' keeps nothing and asks nobody');
  for (const f of ['corbett.js', '../dmr/desktop/corbett.js']) assert.ok(!/\d+\.\d+\.\d+\.\d+/.test(read(f)), f + ': no addresses'); });
Date.now = realNow; if (!process.exitCode) console.log('corbett: ' + n + ' passed'); else console.log('corbett: failed, ' + n + ' passed');
