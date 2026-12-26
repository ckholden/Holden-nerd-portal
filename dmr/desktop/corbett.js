/* The Corbett link in the PC app: its status and one ON/OFF switch. All the rules are in /dmrptt/corbett.js, shared with the phone app;
   this file only draws. In a wide window the box stands in the right column, in #conCorbett (console.js makes that and hides it while it is
   empty). A small window and the classic console have no such column: there a toolbar button shows the state, and it or Radio > Corbett
   link opens the same box. Without a corbett field from the server there is nothing at all. Runs after console.js, before the page's module. */
(function () {
  'use strict';
  var H = window.HoldenCorbett, root = document.documentElement, $ = function (i) { return document.getElementById(i); }; if (!H) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function set(e, t) { if (e.textContent !== t) e.textContent = t; }      // written only when it changes, so it is read out once

  var css = el('style'); css.textContent = [
    '.crb{display:inline-block;flex:0 0 auto;width:13px;height:13px;border:1px solid #000;border-radius:50%;background:#3b3b3b}.crb.rdy{background:#fff}.crb.wait,.crb.warn{background:#ffb020}.crb.ok{background:#2ee06f;box-shadow:0 0 6px #2ee06f}',
    '.crow{display:flex;align-items:center;gap:8px;padding:7px 8px;font-size:14px;line-height:1.25}.crow p{flex:1 1 auto;min-width:0;margin:0;overflow-wrap:anywhere}.window .crow button,#corbPop .crow button{flex:0 0 auto;width:76px;min-width:0;height:32px;padding:0;font-size:14px;font-weight:bold;border-width:2px}.window .crow button.on,#corbPop .crow button.on{background:var(--green);color:#fff}.window .crow button:disabled,#corbPop .crow button:disabled{background:var(--face);color:var(--hint);text-shadow:none}',
    '#corbPop{position:fixed;right:8px;bottom:32px;z-index:35;width:310px;box-shadow:3px 3px 0 rgba(0,0,0,.4)}html:not(.con2) #corbPop{right:auto;left:10px;width:252px}#corbPop .titlebar{height:24px;font-size:14px}#corbPop .tbtn{width:22px;height:19px}',
    '.con2 #conBar #conCorb{width:112px;padding:1px 4px}#conCorb>span{display:flex;align-items:center;gap:5px;white-space:nowrap}#conCorb .crb{width:11px;height:11px}#conBar.cslim #conCorb{width:66px}#conBar.cslim #conCorb>span,#conBar.ctiny #conCorb>span{flex-direction:column;gap:4px}#conBar.cslim #conCorb b,#conBar.ctiny #conCorb b{display:none}.con2 #conBar.ctiny #conCorb{width:40px;min-width:0;padding:1px 0}#conBar.ctiny #conCorb u{display:none}.con2 #conBar.cpack .tool{min-width:0;padding:1px 2px}#conBar.cnone #conCorb{display:none!important}#conBar.cnoday #conClock div,#conBar.cnoclk #conClock{display:none}#conCorb u{text-decoration:none}',
    '.con2:not(.consmall) #conCorb,.con2:not(.consmall) #corbPop,.con2:not(.consmall) #miCorbett{display:none!important}'
  ].join('\n'); document.head.appendChild(css);

  /* one box: the lamp, the words, the switch. The column and the small window each have their own */
  function card(host) {
    var row = el('div', 'crow'), lamp = el('i', 'crb'), p = el('p'), line = el('span'), rest = el('span'), b = el('button'); b.type = 'button';
    line.setAttribute('role', 'status'); b.setAttribute('role', 'switch'); p.appendChild(line); p.appendChild(rest); row.appendChild(lamp); row.appendChild(p); row.appendChild(b); host.appendChild(row);
    b.onclick = function () { this.blur(); link.tap(); };      // no focus left behind: the space bar talks here
    return function (v) {
      lamp.className = 'crb ' + v.lamp; set(line, v.line); set(rest, v.left); set(b, v.label); b.className = v.on && v.tap !== null ? 'on' : '';
      b.setAttribute('aria-checked', String(v.on)); b.setAttribute('aria-label', v.name); b.disabled = v.tap === null;
    };
  }

  var mi = el('div', 'mi'); mi.id = 'miCorbett'; mi.dataset.a = 'corbett'; mi.style.display = 'none'; $('miGriz').parentNode.insertBefore(mi, $('miGriz').nextSibling);
  var mn = el('span'), mk = el('span', 'k'); mi.appendChild(mn); mi.appendChild(mk); mi.addEventListener('click', open);
  var tool = null, lampT, stateT, before = $('conGriz');
  if (before) {
    tool = el('button', 'tool'); tool.type = 'button'; tool.id = 'conCorb'; tool.style.display = 'none';
    var top = el('span'); lampT = el('i', 'crb'); top.appendChild(lampT); var nm = el('span', '', 'Corb'); nm.appendChild(el('u', '', 'ett')); top.appendChild(nm); stateT = el('b'); tool.appendChild(top); tool.appendChild(stateT);
    tool.onclick = function () { this.blur(); if (pop) close(); else open(); }; before.parentNode.insertBefore(tool, before.nextSibling);
  }

  var pop = null, popT, popPaint, boxT, boxPaint = null;
  function open() {
    var v = link.view(); if (!v || pop) return;
    pop = el('div', 'dlg'); pop.id = 'corbPop'; pop.setAttribute('role', 'dialog');
    var bar = el('div', 'titlebar'), bs = el('span', 'btns'), x = el('button', 'tbtn', '\u2715'); popT = el('span', 'txt'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = close;
    bs.appendChild(x); bar.appendChild(popT); bar.appendChild(bs); pop.appendChild(bar); popPaint = card(pop); document.querySelector('.window').appendChild(pop); draw(v);
  }
  function close() { if (pop) pop.remove(); pop = null; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  function draw(v) {
    var host = $('conCorbett'), show = v ? '' : 'none';
    mi.style.display = show; if (tool) { tool.style.display = show; room(v); }
    if (!v) { close(); if (host) host.textContent = ''; boxPaint = null; return; }
    if (host) { if (!boxPaint) { host.textContent = ''; boxT = el('div', 'conhead'); host.appendChild(boxT); boxPaint = card(host); } set(boxT, v.name); boxPaint(v); }
    if (pop) { set(popT, v.name); pop.setAttribute('aria-label', v.name); popPaint(v); }
    set(mn, v.name + '...'); set(mk, v.chip);
    if (tool) { lampT.className = 'crb ' + v.lamp; set(stateT, v.chip); tool.title = v.name + ': ' + v.line + v.left; tool.setAttribute('aria-label', v.name + ': ' + v.chip); }
  }
  /* room for the button: first the date goes, then the clock (as it already does in the smallest window with Phone), then the words on it,
     then all the buttons get narrower, and at last this one goes (Radio > Corbett link stays) */
  function room(v) {
    var bar = $('conBar'); if (!bar || (!v && !bar.className)) return;
    ['', 'cnoday', 'cnoclk', 'cslim cnoclk', 'ctiny cnoclk', 'ctiny cnoclk cpack', 'cnone cnoclk cpack'].every(function (c) { bar.className = c; return v && root.classList.contains('consmall') && bar.scrollWidth > bar.clientWidth; });
  }
  addEventListener('resize', function () { room(link.view()); });
  if ($('conBar')) new MutationObserver(function () { room(link.view()); }).observe($('conBar'), { subtree: true, attributes: true, attributeFilter: ['style', 'hidden'] });      // another button came or went
  var page = null, link = H.make({ up: function () { return !!page && page.up(); }, send: function (o) { page.send(o); }, draw: draw });
  window.dmrCorbett = { hello: link.hello, frame: link.frame, off: link.off, draw: function () { if (link.view()) link.draw(); }, use: function (p) { page = p; } };
})();
