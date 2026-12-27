/* The patch board in the PC app (12-27): View > Patch board, KJ7DTS only, by the same rule as Recordings. The board itself is /dmrptt/patchboard.js; this is its
   window: where it stands, its keys, and "Pop out" (the same board on a page of its own, dmr/desktop/patch.html).
   Opening, closing and popping out send nothing: what is linked stays linked. Space does not talk while it is open; the pedal and the talk button do. */
(function () {
  'use strict';
  var OWNER = 'KJ7DTS', C = window.DmrCalls, P = window.HoldenPatch, root = document.documentElement; if (!C || !C.read || !P) return;          // C.read: calls.js really is there, as in recordings.js
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  var css = el('style'); css.textContent = [
    '#patchWin{position:absolute;left:6px;right:6px;top:6px;bottom:6px;z-index:20;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--face);border:2px solid;border-color:var(--hi) var(--shadow) var(--shadow) var(--hi);box-shadow:2px 2px 0 rgba(0,0,0,.35)}#patchWin:focus{outline:none}.night #patchWin{color-scheme:dark}.window .body.patch{position:relative}',
    /* the upgraded console: over the boxes and the log, as Recordings; the toolbar, the display and the right column stay */
    '.con2 #patchWin{inset:0;grid-column:1/2;grid-row:3/5;box-shadow:none}.con2.consmall #patchWin.low{grid-row:2/5}',
    '#patchWin .titlebar{height:26px;font-size:14px;-webkit-app-region:no-drag}#patchWin .tbtn{width:24px;height:22px;font-size:12px}#patchWin .tbtn.pop{width:auto;padding:0 10px;font-size:14px;line-height:1}#patchWin .titlebar button:focus-visible{outline:2px solid #fff;outline-offset:-4px}#patchBody{flex:1 1 auto;min-height:0}'
  ].join('\n'); document.head.appendChild(css);

  var mi = el('div', 'mi', 'Patch board...'), after = document.getElementById('miRec') || document.querySelector('.mi[data-a=monitor]'), win = null, board = null, see = null, last = null;
  mi.id = 'miPatch'; mi.dataset.a = 'patchboard'; mi.style.display = 'none'; after.parentNode.insertBefore(mi, after.nextSibling); mi.addEventListener('click', open);
  function mine() { return C.who() === OWNER && P.able(); }
  function look() { mi.style.display = mine() ? '' : 'none'; if (win && !mine()) close(); }
  function button(text, name, f, cls) { var b = el('button', 'tbtn' + (cls || ''), text); b.type = 'button'; b.setAttribute('aria-label', name); b.title = name; b.onclick = f; return b; }

  function open() {
    if (!mine()) return; if (win) { board.focus(); return; }
    var rec = document.querySelector('#recWin .titlebar .tbtn'); if (rec) rec.click();          // both stand in the same place: the one he opened last stays
    win = el('div'); win.id = 'patchWin'; win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Patch board'); win.tabIndex = -1;
    var bar = el('div', 'titlebar'), bs = el('span', 'btns'), b = el('div'), body = document.querySelector('.window .body'); b.id = 'patchBody'; bar.appendChild(el('span', 'txt', 'Patch board'));
    bs.appendChild(button('Pop out', 'Pop out: the board on a page of its own', pop, ' pop')); bs.appendChild(button('\u2715', 'Close', close)); bar.appendChild(bs); win.appendChild(bar); win.appendChild(b);
    body.classList.add('patch'); body.appendChild(win); place(); if (covered() && window.DmrPanel && DmrPanel.isOpen()) DmrPanel.toggle(); if (covered()) { close(); return; }
    board = P.mount(b, { look: 'pc', leave: close, listen: window.HoldenGriz.page.asl() ? function (n) { window.HoldenGriz.page.listen(n); } : null });
    see = new MutationObserver(clash); see.observe(body, { attributes: true, attributeFilter: ['class'] }); board.focus(); hint();
  }
  /* it lies over the talk boxes, and it also goes by itself: the second half of a double click must not land on them. Not when Recordings takes its place: that window can be used at once */
  function close() {
    if (!win) return; if (!document.getElementById('recWin')) window.HoldenGriz.page.shield(); var w = win; win = null; if (board) board.close(); board = null; w.remove(); document.querySelector('.window .body').classList.remove('patch'); if (see) see.disconnect(); see = last = null; hint();
  }
  /* the installed app sends this to his default browser (main.js, setWindowOpenHandler); there he signs in once. A second click finds the same window */
  function pop() { window.open(location.origin + '/dmr/desktop/patch.html', 'hdmr-patch', 'popup,width=1100,height=760'); }
  function hint() { dispatchEvent(new Event('recwin')); }          // the line under the talk button names the keys that talk now

  /* where it stands, and what it makes way for: the same as the Recordings window */
  function place() {
    if (!win) return; var z = parseFloat(root.style.getPropertyValue('--z')) || 1; win.classList.toggle('low', innerHeight / z < 560); if (root.classList.contains('con2')) return;
    win.style.bottom = Math.max(6, (win.parentNode.getBoundingClientRect().bottom - document.getElementById('ptt').closest('fieldset').getBoundingClientRect().top) / z + 6) + 'px';
  }
  function covered() { var p = document.getElementById('phonePanel'); if (!win || !p || !win.parentNode.classList.contains('phone')) return false; var a = win.getBoundingClientRect(), b = p.getBoundingClientRect(); return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }
  function clash() { if (covered()) close(); }
  addEventListener('resize', function () { place(); setTimeout(clash, 0); });
  addEventListener('recwin', function () { if (win && document.getElementById('recWin')) close(); });
  document.addEventListener('focusin', function (e) {          // Find and the messages lie behind it
    if (!win) return; if (win.contains(e.target)) { last = e.target; return; } if (!/^(chatin|tgsearch)$/.test(e.target.id)) return;
    if (e.relatedTarget && e.relatedTarget.closest('#askScrim')) (last && last.isConnected ? last : win).focus({ preventScroll: true });
    else close(); });
  document.addEventListener('keydown', function (e) {
    if (!win || e.key !== 'Escape' || e.isComposing) return; var g = document.getElementById('griz');
    if ((g && !g.hidden) || document.querySelector('#gzask,.scrim.on,.menubar .m.open,.tilemenu,#corbPop')) return;
    if (!board.escape()) close(); }, true);

  /* index.html asks recKeys (recordings.js) which keys must not talk. This window has the same rule, so it joins that question and the page itself needs no change */
  window.patchKeys = function (code) { return !!(win && board && board.keys(code)); };
  var was = window.recKeys; window.recKeys = function (code) { return window.patchKeys(code) || !!(was && was(code)); };
  C.on(look); look();
})();
