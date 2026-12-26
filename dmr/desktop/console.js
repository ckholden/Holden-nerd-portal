/* The upgraded dispatch console (12-25, Christian: keep the 90s console look, upgrade it). It only rearranges the panels that are already
   in index.html and draws lamps, tabs and a call log from what those panels say. It never sends anything and never touches push-to-talk:
   every button here is the page's own button, or clicks it. View > Classic console brings the old arrangement back.
   Runs BEFORE the page's module, which finds everything by id as before. */
(function () {
  'use strict';
  var seen = {}, $ = function (i) { return seen[i] || (seen[i] = document.getElementById(i)); }, root = document.documentElement, classic = false;
  try { classic = localStorage.getItem('dmr_console') === 'classic'; } catch (e) {}
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function box(title, id) { var f = el('fieldset', 'grp'); f.id = id; f.appendChild(el('legend', '', title)); return f; }

  /* View menu: one click there, one click back. Not while talking: it reloads the page */
  var mi = el('div', 'mi'), night = document.querySelector('.mi[data-a=togglenight]');
  mi.id = 'miConsole'; mi.dataset.a = 'console-look'; mi.appendChild(el('span', '', classic ? 'Upgraded console' : 'Classic console'));
  mi.firstChild.insertBefore(el('span', 'tick'), mi.firstChild.firstChild);
  mi.addEventListener('click', function () { if ($('ptt').classList.contains('tx')) return;
    try { if (classic) localStorage.removeItem('dmr_console'); else localStorage.setItem('dmr_console', 'classic'); } catch (e) {} location.reload(); });
  night.parentNode.insertBefore(mi, night.nextSibling);
  if (classic) return;
  root.classList.add('con2');

  var css = el('style'); css.textContent = [
    '.con2 .window{font-size:14px}.con2 .window button,.con2 .window input[type=text]{font-size:14px}.con2 .window .hint{font-size:14px}',
    '.con2 .window>.titlebar{height:24px;font-size:14px}.con2 .window>.titlebar .tbtn{width:22px;height:19px;font-size:12px;line-height:14px}',
    '.con2 .menubar>.m>.lbl{padding:3px 9px}.con2 .menu .mi{padding:5px 18px 5px 10px}',
    '.con2 .window .body{display:grid;grid-template:auto minmax(0,1fr) auto/minmax(0,34%) minmax(0,1fr);gap:6px 8px;padding:6px 8px}.con2 .body .grp{margin:0;padding:4px 8px 7px}',
    '#conTop,#conTx{grid-column:1/3}.con2 .conrow{display:flex;gap:8px;height:100%}.con2 .conside{flex:0 0 auto;width:clamp(196px,24%,270px);display:flex;flex-direction:column;justify-content:space-between;gap:5px;min-width:0}',
    /* the display */
    '#conLcd{flex:1;min-width:0;height:122px;padding:6px 12px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;color:#4be388;font-family:Consolas,"Courier New",monospace;background:#071a0a repeating-linear-gradient(0deg,rgba(0,0,0,.28) 0 1px,transparent 1px 3px)}',
    '#conLcd>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 0 auto}.con2 #curTgName{font-size:28px;font-weight:bold;line-height:1.1;text-shadow:0 0 7px rgba(75,227,136,.45)}#conSub{font-size:15px}',
    '.con2 #rx,.con2 #rx.on{margin:0;padding:0;min-height:0;border:0;background:none;color:#4be388;font-size:16px}.con2 #rx.on{color:#fff}',
    '#conOut{font-size:15px;font-weight:bold}#conOut.am,#conLcd #aslLinks{color:#ffb43a}#conLcd #aslLinks{padding:0;font-size:14px;white-space:normal;max-height:34px;overflow-y:auto}#conLcd #aslLinks[hidden]{display:none}#conLcd #aslLinks *{color:inherit}#conLcd .patchbar{margin:0;font-size:14px}',
    /* lamps */
    '.con2 .lamps{display:grid;grid-template-columns:1fr 1fr;gap:4px 6px;font-weight:bold}.con2 .lamp{display:inline-block;flex:0 0 auto;width:13px;height:13px;margin-right:6px;border:1px solid #000;border-radius:50%;background:#3b3b3b;vertical-align:-2px;box-shadow:inset 1px 1px 2px rgba(255,255,255,.35)}',
    '.con2 .on>.lamp{background:#36e27a;box-shadow:0 0 7px #36e27a}.con2 .on.red>.lamp{background:#ff3b30;box-shadow:0 0 8px #ff3b30}.con2 .on.am>.lamp{background:#ffb020;box-shadow:0 0 7px #ffb020}',
    '.con2 .vu{height:18px;flex:0 0 auto}.con2 .vu::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 8px,#000 8px 10px)}',
    '.con2 .conside button{height:30px;min-width:0;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#conHome{font-weight:bold}',
    /* channel modules: the page sets their colours inline, so these have to win */
    '#conLeft{display:flex;flex-direction:column;gap:6px;min-height:0;overflow-y:auto}#conLeft>.grp{flex:0 0 auto}.con2 #consoleGrid{gap:6px!important;margin:0!important}',
    '.con2 #consoleGrid>div{padding:4px 5px 5px!important;gap:4px!important;background:var(--face)!important;border:2px solid!important;border-color:var(--hi) var(--dark) var(--dark) var(--hi)!important;min-width:0}.con2 #consoleGrid>div.cur{outline:2px solid #1084d0;outline-offset:-1px}',
    '.con2 #consoleGrid>div>div:first-child{font-size:14px!important;color:var(--ink)!important}.con2 #consoleGrid>div>div:first-child span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.con2 #consoleGrid .rx-led{flex:0 0 auto;width:13px!important;height:13px!important;border-color:#000!important}',
    '.con2 #consoleGrid .mod-call{font-size:14px!important;min-height:22px!important;line-height:20px;padding:0 6px;color:#4be388!important;background:#071a0a;border:1px solid;border-color:var(--shadow) var(--hi) var(--hi) var(--shadow)}.con2 .mod-call.idle{font-size:0!important}.con2 .mod-call.idle::after{content:attr(data-last);font-size:14px}',
    '.con2 #consoleGrid button{font-size:13px!important;min-height:28px!important;padding:0 2px!important}#conCfg{position:absolute;right:8px;top:-17px;padding:0 4px;background:var(--face)}#conCfg a{font-size:14px!important}',
    '#conLink .rowf{gap:8px}#conLink .rowf>span{min-width:0;flex:1 1 auto}.con2 #grizBtn{height:30px;font-weight:bold;padding:0 10px}',
    /* tabs, call log, command line */
    '#conRight{display:flex;flex-direction:column;gap:6px;min-height:0;min-width:0}.con2 #conTabs{padding:0;flex:0 0 auto}.con2 #conTabs .tab{font-size:14px;padding:4px 12px 5px}.con2 #conTabs .tab.on{padding-bottom:7px}.con2 #conTabs .new::after{content:"";display:inline-block;width:9px;height:9px;margin-left:5px;border-radius:50%;background:#ffb020;border:1px solid #000}',
    '#conPages{flex:1 1 55%;min-height:0;margin-top:-6px;padding:8px;display:flex}#conPages>div{flex:1;min-width:0;min-height:0;display:none}#conPages>div.on{display:flex;flex-direction:column}#conStations.on{flex-direction:row!important}.con2 #leftStack{flex:1;max-width:none;min-width:0;flex-direction:row;gap:8px}.con2 #leftStack>.grp{flex:1;max-height:none}',
    '.con2 .list .it{padding:4px 7px}#conLog table{width:100%;border-collapse:collapse;user-select:text}#conLog td,#conLog th{padding:4px 8px;text-align:left;white-space:nowrap}#conLog th{position:sticky;top:0;background:var(--face);border:1px solid;border-color:var(--hi) var(--shadow) var(--shadow) var(--hi)}#conLog tbody tr:nth-child(odd){background:var(--rowhover2)}#conLog tr.live{background:var(--sel)!important;color:#fff;font-weight:bold}#conLog p{margin:0;padding:10px;color:var(--hint)}',
    '.con2 #chatBox{flex:1 1 45%!important;display:flex;flex-direction:column}.con2 .netrow button{padding:4px 9px}.con2 .fam .famrow button{font-size:13px;padding:1px 6px}.con2 .dot.unk{font-size:8px}',
    '.con2.consmall #chatBox{display:none!important}.con2.consmall.concmd #conPages{display:none}.con2.consmall.concmd #chatBox{display:flex!important;flex:1!important;margin-top:-6px!important}.con2:not(.consmall) #conTabs [data-c=cmd]{display:none}.con2.consmall #conTabs .tab{padding-left:9px;padding-right:9px}.con2.consmall #curTgName{font-size:24px}.con2.consmall #conLcd{height:112px}',
    /* transmit. The row is a fixed height and sits at the bottom, so the button never moves */
    '#conTx .conrow{height:44px}#conTx .contalk{flex:1;min-width:0;display:flex;flex-direction:column}.con2 #ptt{flex:1;min-height:0;margin:0;font-family:Tahoma,var(--font);font-size:20px;line-height:1;padding:0 8px;letter-spacing:2px;border-width:3px}.con2 #ptt:not(:disabled):not(.held):not(.tx){background:linear-gradient(#0a9a2c,#007a1c);border-color:#7fe0a0 #003300 #003300 #7fe0a0}.con2 #ptt.tx,.con2 #ptt.tx:disabled{background:linear-gradient(#b40000,#dc1414)}',
    /* no hint under the button (12-26, Christian). Why he can't talk right now still shows, in the display */
    '.con2 #ptthint{display:none}.con2 #ptthint.held{display:block;margin:0;text-align:left;line-height:1.2;font-size:14px;color:#ffb43a}#conLcd.held #conOut,#conLcd.held #aslLinks,#conLcd.held #patchBanner{display:none!important}#conTx .conside{width:clamp(250px,34%,360px);flex-direction:row}#conTx .conside>*{flex:1 1 0;min-width:0}.con2 #conTx .conside button{height:100%}.con2 #spkRow{flex:1;align-items:stretch;margin:0!important}.con2 #spkRow button{height:auto}',
    '.con2.consmall .window .body{grid-template-columns:minmax(0,40%) minmax(0,1fr)}.con2.consmall #conLeft{gap:2px}.con2.consmall #conCh{padding-bottom:4px}.con2.consmall #conLink{border:0;padding:2px 8px 0}.con2.consmall #conLink legend{display:none}.con2.consmall #consoleGrid{gap:4px!important}.con2.consmall #consoleGrid>div{gap:2px!important;padding:2px 5px 4px!important}.con2.consmall #consoleGrid button{min-height:26px!important}.con2.continy #consoleGrid button{font-size:11px!important}',
    '.con2.continy #conLcd{height:74px}.con2.continy #conSub,.con2.continy #conTop .lamps{display:none}.con2.continy #conLcd.held #rx{display:none}.con2.continy #conLcd.held{height:80px;padding:2px 10px}.con2.continy #conLcd.held #curTgName{font-size:20px}.con2.continy #ptthint.held{font-size:13px}.con2.continy .conside button{height:26px}'
  ].join('\n'); document.head.appendChild(css);

  /* ---- move the panels ---- */
  var body = document.querySelector('.window .body'), oldL = body.querySelector('.left'), oldR = body.querySelector('.right'), hid = el('div'); hid.hidden = true;
  var top = box('You\u2019re on', 'conTop'), row = el('div', 'conrow'), lcd = el('div', 'sunken'), side = el('div', 'conside'); lcd.id = 'conLcd';
  var sub = el('div'), out = el('div'); sub.id = 'conSub'; out.id = 'conOut'; out.setAttribute('role', 'status');
  lcd.appendChild($('curTgName')); lcd.appendChild(sub); lcd.appendChild($('rx')); lcd.appendChild(out); lcd.appendChild($('ptthint')); lcd.appendChild($('aslLinks')); lcd.appendChild($('patchBanner'));
  var lamps = el('div', 'lamps'), L = {};
  [['rx', 'Receive', ''], ['tx', 'Transmit', 'red'], ['node', 'On a node', 'am'], ['net', 'Online', '']].forEach(function (d) { var s = el('span', d[2]); s.appendChild(el('i', 'lamp')); s.appendChild(document.createTextNode(d[1])); L[d[0]] = s; lamps.appendChild(s); });
  var home = el('button', '', 'Go to HOLDEN'); home.id = 'conHome'; home.type = 'button'; home.title = 'Back to the family channel'; home.onclick = function () { $('netHolden').click(); };
  side.appendChild(lamps); $('rxvu').style.marginTop = ''; side.appendChild($('rxvu')); side.appendChild($('disconnectBtn')); side.appendChild(home); $('disconnectBtn').style.cssText = '';
  row.appendChild(lcd); row.appendChild(side); top.appendChild(row);

  var left = el('div'), ch = box('Channels', 'conCh'), link = box('Your link', 'conLink'), lr = el('div', 'rowf'), lt = el('span'), cfg = $('consoleGrid').nextElementSibling; left.id = 'conLeft'; link.style.display = 'none';
  cfg.id = 'conCfg'; cfg.style.cssText = ''; cfg.querySelector('a').textContent = 'Change'; cfg.querySelector('a').title = 'Choose the four channels'; var wrap = el('div'); wrap.style.position = 'relative'; wrap.appendChild(cfg); wrap.appendChild($('consoleGrid')); ch.appendChild(wrap);
  lt.appendChild(el('i', 'lamp')); lt.appendChild(document.createTextNode('')); lr.appendChild(lt); lr.appendChild($('grizBtn')); link.appendChild(lr); left.appendChild(ch); left.appendChild(link);

  var right = el('div'), tabs = el('div', 'tabstrip'), pages = el('div', 'raised'), P = {}; right.id = 'conRight'; tabs.id = 'conTabs'; tabs.setAttribute('role', 'tablist'); pages.id = 'conPages';
  [['log', 'Call log'], ['find', 'Find'], ['stations', 'Stations'], ['cmd', 'Command line']].forEach(function (d) { var t = el('div', 'tab', d[1]); t.dataset.c = d[0]; t.setAttribute('role', 'tab'); t.onclick = function () { show(d[0], true); }; tabs.appendChild(t); if (d[0] !== 'cmd') { P[d[0]] = el('div'); pages.appendChild(P[d[0]]); } });
  P.stations.id = 'conStations'; P.stations.appendChild($('leftStack')); var nr = oldL.querySelector('.netrow'); P.find.appendChild(nr); P.find.appendChild($('tgsearch')); P.find.appendChild($('tglist')); $('tgsearch').placeholder = 'Search this network\u2019s channels';
  var log = el('div', 'list sunken'), tbl = el('table'), hd = el('tr'), tb = el('tbody'), empty = el('p', '', 'Calls show here as they happen.'); log.id = 'conLog'; ['Time', 'Channel', 'Call', 'Name', 'Length'].forEach(function (h) { hd.appendChild(el('th', '', h)); });
  var th = el('thead'); th.appendChild(hd); tbl.appendChild(th); tbl.appendChild(tb); log.appendChild(tbl); log.appendChild(empty); P.log.appendChild(log);
  right.appendChild(tabs); right.appendChild(pages); right.appendChild($('chatBox'));

  var tx = box('Transmit', 'conTx'), txr = el('div', 'conrow'), talk = el('div', 'contalk'), ctl = el('div', 'conside'); talk.appendChild($('ptt')); $('netBtn').style.cssText = '';
  ctl.appendChild($('spkRow')); ctl.appendChild($('netBtn')); txr.appendChild(talk); txr.appendChild(ctl); tx.appendChild(txr);
  hid.appendChild(oldL); hid.appendChild(oldR); [top, left, right, tx, hid].forEach(function (e) { body.appendChild(e); });     // the old boxes keep "On air now" and "Last", which the page still writes

  /* ---- tabs ---- */
  var cur = 'log'; try { cur = localStorage.getItem('dmr_contab') || 'cmd'; } catch (e) {}
  function show(t, save) { cur = t; if (save) try { localStorage.setItem('dmr_contab', t); } catch (e) {}
    var s = root.classList.contains('consmall') ? t : t === 'cmd' ? 'log' : t; root.classList.toggle('concmd', s === 'cmd');
    [].forEach.call(tabs.children, function (e) { var on = e.dataset.c === s; e.classList.toggle('on', on); e.setAttribute('aria-selected', String(on)); if (on) e.classList.remove('new'); }); for (var k in P) P[k].classList.toggle('on', k === s); }
  function fit() { var z = parseFloat(root.style.getPropertyValue('--z')) || 1, w = innerWidth / z, h = innerHeight / z; root.classList.toggle('consmall', w < 900 || h < 700); root.classList.toggle('continy', h < 560); show(cur); }
  addEventListener('resize', fit); new MutationObserver(fit).observe(root, { attributes: true, attributeFilter: ['style'] });
  function see(node, f, o) { new MutationObserver(f).observe(node, o || { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled'] }); }
  see($('chatlog'), function () { if (root.classList.contains('consmall') && cur !== 'cmd') tabs.lastChild.classList.add('new'); }, { childList: true });
  $('tgsearch').addEventListener('focus', function () { if (cur !== 'find') show('find'); });

  /* ---- display and lamps: read from what the page already shows ---- */
  function set(e, t) { if (e.textContent !== t) e.textContent = t; }
  function lampOn(e, on) { e.classList.toggle('on', !!on); }
  function short() { return $('curTgName').textContent.replace(/\s*\((repeater|hub|hub, on the air)\)$/, ''); }
  function paint() {
    var num = $('sTg').textContent, net = $('sNet').textContent, up = /\bok\b/.test($('cdot').className), node = /^(Node|Reflector) \d/.test(num), none = /^(Not |TG -|-)/.test(num) || num === 'TG 4000' || num === 'TG 0', asl = /^AllStar/i.test(net);
    set(sub, net === '-' ? '' : net + ', ' + num); $('curTgName').title = $('curTgName').textContent;
    var o = !up ? 'Not online' : $('ptt').disabled ? 'Listen only: you can hear and chat' : none ? 'No channel picked' : asl ? 'Goes out on this node and all it is linked to' : 'Goes out on ' + (node ? 'this ' + (/^R/.test(num) ? 'reflector' : 'node') : net + ' ' + num);
    set(out, o); lcd.classList.toggle('held', $('ptthint').classList.contains('held')); out.classList.toggle('am', up && node);
    lampOn(L.rx, $('rx').classList.contains('on')); lampOn(L.tx, $('ptt').classList.contains('tx')); lampOn(L.node, up && node); lampOn(L.net, up);
    home.style.display = $('netHolden').style.display; home.disabled = /^HOLDEN/i.test(net) && num === 'TG 33611';
    link.style.display = $('grizBtn').style.display === 'none' ? 'none' : ''; var held = false; try { held = !!(window.HoldenGriz && HoldenGriz.linked && HoldenGriz.linked()); } catch (e) {}
    lt.className = held ? 'on am' : ''; if (lt.lastChild.data !== (held ? 'Repeaters linked' : 'Open to check')) lt.lastChild.data = held ? 'Repeaters linked' : 'Open to check';
  }
  ['curTgName', 'sTg', 'sNet', 'cdot', 'ptt', 'netHolden', 'grizBtn'].forEach(function (i) { see($(i), paint); }); setInterval(paint, 5000);

  /* ---- call log: each over heard here, and his own ---- */
  var live = null;
  function clock(d) { return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ [AP]M$/i, ''); }
  function end(tail) { if (!live) return; var s = Math.max(1, Math.round((Date.now() - live.t - tail) / 1000)); live.row.className = ''; live.row.lastChild.textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); live = null; }
  function start(key, call, name) { var r = el('tr', 'live'); [clock(new Date()), short(), call, name, 'now'].forEach(function (t) { r.appendChild(el('td', '', t)); }); empty.hidden = true; tb.insertBefore(r, tb.firstChild); while (tb.children.length > 200) tb.removeChild(tb.lastChild); live = { key: key, t: Date.now(), row: r }; }
  function heard() { var on = $('rx').classList.contains('on'), m = /^(\S+)(?: \((.*)\))?$/.exec($('onair').textContent.trim()); paint();
    if (!on) { if (live && live.key !== 'me') end(1600); return; } if (!m || m[1] === '-') return;
    if (live && live.key === m[1]) return; end(0); start(m[1], m[1], m[2] || ''); }
  see($('rx'), heard); see($('onair'), heard);
  see($('sTx'), function () { var on = $('sTx').textContent === 'TX'; if (on && !(live && live.key === 'me')) { end(0); start('me', 'You', ''); } else if (!on && live && live.key === 'me') end(0); });

  /* ---- channel modules: which one he is on, and who was last on each ---- */
  see($('consoleGrid'), function () { [].forEach.call($('consoleGrid').children, function (c) { var b = c.querySelector('.select-btn'), t = c.querySelector('.mod-call'); if (!b || !t) return;
    c.classList.toggle('cur', b.textContent === 'ACTIVE'); var x = t.textContent.trim(); if (x && !/^(-|NOT SET UP|ACTIVE)$/.test(x)) t.dataset.last = x.split(/\s/)[0] + ' ' + clock(new Date()); t.classList.toggle('idle', x === '-' && !!t.dataset.last); }); }, { childList: true, characterData: true, subtree: true });
  fit(); paint();
})();
