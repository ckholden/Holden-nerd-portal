/* The dispatch console look (12-26, Christian: think Motorola dispatch console). It only rearranges the panels that are already
   in index.html and draws the toolbar, the display, tabs and a call log from what those panels say. The channel boxes are the page's own (renderTiles). It never sends anything and never touches push-to-talk:
   every button here is the page's own button, or clicks it. View > Classic console brings the old arrangement back.
   Runs BEFORE the page's module, which finds everything by id as before. */
(function () {
  'use strict';
  var seen = {}, $ = function (i) { return seen[i] || (seen[i] = document.getElementById(i)); }, root = document.documentElement, classic = false;
  try { classic = localStorage.getItem('dmr_console') === 'classic'; } catch (e) {}
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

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
    '.con2{--tile:#000541;--say:#b9c4ff;--who:#ffe94a}.con2 .window{font-size:14px}.con2 .window button,.con2 .window input[type=text]{font-size:14px}.con2 .window .hint{font-size:14px}.con2:not(.night) .window{--face:#c6c6c6}',
    '.con2 .window>.titlebar{height:24px;font-size:14px}.con2 .window>.titlebar .tbtn{width:22px;height:19px;font-size:12px;line-height:14px}',
    '.con2 .menubar>.m>.lbl{padding:3px 9px}.con2 .menu .mi{padding:5px 18px 5px 10px}',
    '.con2 .window .body{display:grid;grid-template:44px auto auto minmax(0,1fr)/minmax(0,1fr) 300px;gap:7px 8px;padding:6px 8px 4px}.con2 .body .grp{margin:0;padding:4px 8px 7px}#conBar,#conLcd{grid-column:1/3}#conCh,#conWork{grid-column:1}#conRight{grid-column:2;grid-row:3/5}',
    /* the toolbar. The talk button is the first thing in it, at a fixed size: it never moves */
    '#conBar{display:flex;gap:5px;height:44px;min-width:0}#conBar>*{flex:0 0 auto;margin:0}.con2 #ptt{position:relative;width:176px;height:44px;min-height:0;max-height:44px;margin:0 12px 0 0;padding:0 8px 0 44px;font-size:0;border:2px solid;color:#fff;background:#8c8c8c;border-color:#ddd #555 #555 #ddd;text-shadow:none}.con2 #ptt::after{content:"Transmit";text-transform:none;font:bold 18px Tahoma,sans-serif;letter-spacing:.3px}.con2 #ptt::before{content:"";position:absolute;left:16px;top:7px;width:22px;height:26px;background:#fff04a;clip-path:polygon(60% 0,10% 54%,40% 54%,25% 100%,90% 38%,55% 38%)}',
    '.con2 #ptt:not(:disabled):not(.held):not(.tx){background:#0b7d25;border-color:#7fe0a0 #033 #033 #7fe0a0}.con2 #ptt.held::before,.con2 #ptt:disabled::before{background:#ddd}.con2 #ptt.tx,.con2 #ptt.tx:disabled{background:#d01212;border-color:#600 #f99 #f99 #600}.con2 #ptt.tx::after{content:"Talking"}.con2 #ptt:disabled::after{content:"Listen only";font-size:16px}.con2 #ptt:focus{outline-color:#fff}',
    '.con2 #conBar .tool{min-width:62px;height:44px;padding:1px 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;line-height:1.1;border-width:2px}.con2 #conBar .tool svg{width:19px;height:19px;fill:currentColor}.con2 #conBar .tool:disabled svg{opacity:.45}.con2 #spkRow{display:flex;gap:5px;margin:0!important}.con2 #spkRow button{height:44px;width:84px;min-width:0;padding:1px 4px;white-space:normal;line-height:1.15;border-width:2px}.con2 #spkRow button[hidden]{display:none}',
    '#conClock{margin-left:auto!important;text-align:right;line-height:1.1;white-space:nowrap;align-self:center}#conClock b{font-size:25px;font-variant-numeric:tabular-nums}#conClock div{font-size:14px}',
    /* the green display */
    '#conLcd{min-width:0;height:88px;padding:5px 8px 5px 14px;display:flex;gap:12px;align-items:center;overflow:hidden;color:#5dff8a;background:#0c2a12;border:2px solid;border-color:#444 #fff #fff #444}.night #conLcd{border-color:#000 #5a5a5a #5a5a5a #000}#conLcd .main{flex:1;min-width:0}#conLcd .main>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#conLcd .r1{display:flex;gap:14px;align-items:baseline}#conName{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:23px;font-weight:bold;line-height:1.15}',
    '.con2 #rx,.con2 #rx.on{flex:1 1 0;min-width:0;margin:0;padding:0;min-height:0;border:0;background:none;color:#5dff8a;font-size:17px;font-weight:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.con2 #rx.on{color:#fff}.con2 #rx.idle{font-size:0}.con2 #rx.idle::after{content:attr(data-last);font-size:17px}',
    '#conOut{font-size:14px;color:#a8f5bd;margin-top:2px}#conOut.am,#conLcd #aslLinks{color:#ffc246}#conLcd #aslLinks{padding:0;font-size:14px;line-height:17px;margin:0;white-space:normal;max-height:34px;overflow-y:auto}#conLcd #aslLinks[hidden]{display:none}#conLcd #aslLinks *{color:inherit}#conLcd .patchbar{margin:0;font-size:14px;padding:1px 6px}.con2 #ptthint{display:none}.con2 #ptthint.held{display:block;margin:2px 0 0;text-align:left;line-height:1.2;font-size:14px;color:#ffc246;white-space:normal}#conLcd.held #conOut,#conLcd.held #aslLinks,#conLcd.held #patchBanner{display:none!important}',
    '#conSay{flex:0 0 auto;font-size:15px;font-weight:bold;letter-spacing:.5px}#conLcd.tx #conSay{color:#ff8a80}#conLcd.rx #conSay{color:#fff}#conLcd.warn #conSay{color:#ffc246}#conLcd .acts{flex:0 0 auto;display:flex;flex-direction:column;gap:4px;width:170px}#conLcd .acts button{height:27px;min-width:0;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    /* the channel boxes */
    '#conCh{padding:7px;max-height:calc((100vh / var(--z,1) - 216px) * .56);overflow-y:auto;border:2px solid;border-color:var(--hi) var(--shadow) var(--shadow) var(--hi)}.con2 #consoleGrid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:7px!important;margin:0!important}',
    '.tile{position:relative;height:66px;display:grid;grid-template-columns:44px minmax(0,1fr);background:var(--tile);color:#fff;border:3px solid;border-color:#8a8ab0 #222 #222 #8a8ab0}.con2 .tile button{min-width:0;font-family:Tahoma,var(--font);text-shadow:none}',
    '.con2 .tile .ptt-btn{margin:2px;padding:0;background:#c6c6c6;color:#000;border:2px solid;border-color:#fff #555 #555 #fff;font-size:14px;font-weight:bold;letter-spacing:-.3px}.con2 .tile .ptt-btn[data-face=link]{border-color:#ffb020 #a06000 #a06000 #ffb020}.con2 .tile .ptt-btn[data-face=on]{background:#dcdcdc;color:#333;border-color:#999}.tile .ptt-btn svg{width:22px;height:27px;display:block;margin:auto;fill:#e9b800;stroke:#000;stroke-width:.8;pointer-events:none}',
    '.con2 .tile .select-btn{background:none;border:0;color:inherit;text-align:left;padding:2px 20px 0 6px;display:block;overflow:hidden;line-height:1.22}.tile .select-btn>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tile b{font-size:15px}.tile .mod-call{font-size:14px;min-height:17px;color:var(--who);white-space:pre!important}.tile .mod-say{font-size:14px;color:var(--say)}.con2 .tile .select-btn:focus-visible{outline:2px dotted #fff;outline-offset:-3px}',
    '.tile .rx-led{position:absolute;right:5px;top:5px;width:12px;height:12px;border-radius:50%;border:1px solid #000;background:#444}.con2 .tile .more{position:absolute;right:0;bottom:0;width:24px;height:26px;padding:0;background:none;border:0;color:inherit;font-size:14px}.con2 .tile .more:hover{background:rgba(128,128,128,.35)}',
    '.tile.sel{background:#fff;color:#000;border-color:#1fae2b;--who:#000;--say:#333}.night .tile.sel{background:#dfe6ee}.con2 .tile.sel .select-btn:focus-visible{outline-color:#000}.tile[data-st=rx]{background:#d9ffe4}.night .tile[data-st=rx]{background:#c4f3d2}.tile[data-st=rx] .rx-led{background:#2ee06f;box-shadow:0 0 6px #2ee06f}.tile[data-st=tx]{background:#ffdcd8;border-color:#d01212}.tile[data-st=tx] .rx-led{background:#ff3b30}.tile[data-st=tx] .ptt-btn{background:#d01212}.tile[data-st=wait] .rx-led{background:#ffb020}.tile[data-st=air]{background:#0b4a1c;border-color:#2ee06f;--who:#fff;--say:#8dffb4}.tile[data-st=air] .rx-led{background:#2ee06f;box-shadow:0 0 6px #2ee06f}.tile[data-st=air] .mod-say{font-weight:bold}',
    '.tile.add{display:block;background:none;border:2px dashed var(--shadow)}.con2 .tile .addbtn{width:100%;height:100%;background:none;border:0;color:var(--ink);line-height:1.3}.tile .addbtn b,.tile .addbtn span{display:block}.con2 .tilemenu{display:block;position:fixed;right:auto;z-index:60;min-width:220px;max-width:340px;font-size:14px}.con2 .tilemenu .mi{width:100%;border:0;background:none;color:var(--ink);font-size:14px;text-align:left}.con2 .tilemenu .mi:hover,.con2 .tilemenu .mi:focus{background:var(--sel);color:#fff;outline:none}.con2 .tilemenu .mi:focus .k{color:#c8dcf0}',
    /* under the boxes: call log, Find, messages */
    '#conWork{display:flex;flex-direction:column;min-height:0;min-width:0}.con2 #conTabs{padding:0;flex:0 0 auto}.con2 #conTabs .tab{font-size:14px;padding:4px 14px 5px}.con2 #conTabs .tab.on{padding-bottom:7px}.con2 #conTabs .new::after{content:"";display:inline-block;width:9px;height:9px;margin-left:5px;border-radius:50%;background:#ffb020;border:1px solid #000}',
    '#conPages{flex:1;min-height:0;padding:7px;display:flex;gap:8px}#conPages>div{flex:1 1 0;min-width:0;min-height:0;display:none}#conPages>div.on{display:flex;flex-direction:column}.con2 #conPages .netrow button{padding:4px 9px}#conPeople.on{flex-direction:row!important;overflow-y:auto}.con2 #chatBox{flex:1!important;border:0;padding:0!important;display:flex;flex-direction:column;min-width:0}.con2 #chatBox legend{display:none}.con2 #chatBox .rowf input{height:30px}.con2 #chatBox .rowf button{height:30px}',
    '.con2 .list .it{padding:4px 7px}#conLog table{width:100%;border-collapse:collapse;user-select:text}#conLog td,#conLog th{padding:4px 8px;text-align:left;white-space:nowrap}#conLog td{border-bottom:1px solid var(--rowline)}#conLog th{position:sticky;top:0;background:var(--face);border:1px solid;border-color:var(--hi) var(--shadow) var(--shadow) var(--hi)}#conLog tr.live td{background:var(--sel);color:#fff;font-weight:bold}#conLog p{margin:0;padding:10px;color:var(--hint)}',
    '#conCorbett:empty{display:none}.conhead{padding:4px 8px;font-weight:bold;background:#000080;color:#fff;flex:0 0 auto}#conRight{display:flex;flex-direction:column;gap:7px;min-height:0;min-width:0}#conRight>div:not(:empty){border:2px solid;border-color:var(--hi) var(--shadow) var(--shadow) var(--hi)}#conLink .rowf{gap:8px;padding:7px 8px}#conLink .rowf>span{min-width:0;flex:1 1 auto}.con2 #grizBtn{height:30px;font-weight:bold;padding:0 10px}#conPpl{flex:1;min-height:0;display:flex;flex-direction:column}#conPpl .in{flex:1;min-height:0;overflow-y:auto;padding:6px;display:flex}',
    '.con2 #leftStack{flex:1;max-width:none;min-width:0;gap:7px}#conPpl #leftStack{flex-direction:column}#conPeople #leftStack{flex-direction:row}.con2 #leftStack>.grp{flex:0 0 auto;max-height:none}#conPeople #leftStack>.grp{flex:1 1 0}.con2 #presence{min-height:32px}#conPpl #presence{max-height:130px}.con2 .fam .famrow{padding:4px 5px}.con2 .fam .famrow button{font-size:14px;padding:2px 7px}.con2 .dot.unk{font-size:8px}',
    '#conFlt{display:flex;gap:4px;flex:0 0 auto;margin-bottom:5px}.con2 #conFlt button{padding:4px 12px;min-width:0}#conWipe{margin-left:auto}.con2 #conFlt button[aria-pressed=true]{background:#000080;color:#fff}.con2 #conFlt button.am:not([aria-pressed=true]){background:#ffb020;color:#000;font-weight:bold}#conTabs .tab.miss{color:#a04a00;font-weight:bold}.night #conTabs .tab.miss{color:#ffc246}',
    '#conLog td:first-child,#conLog th:first-child{padding:2px 0 2px 5px;width:36px}.con2 #conLog .pl{min-width:0;width:30px;height:24px;padding:0;font-size:12px;line-height:1}#conLog td,#conLog th{padding-left:6px;padding-right:6px}#conLog td:nth-child(3){max-width:120px;overflow:hidden;text-overflow:ellipsis}#conLog td:nth-child(5){max-width:90px;overflow:hidden;text-overflow:ellipsis}#conLog td:nth-child(6){max-width:0;width:99%;overflow:hidden;text-overflow:ellipsis}.con2.night #conLog,.con2.night #conCh{color-scheme:dark}.con2.conwide #conLog{overflow-x:hidden}.con2.consmall #conClock div{display:none}.con2.consmall #conClock b{font-size:20px}#conLog tr.on td{background:#000080;color:#fff}#conLog tr.ms td{font-weight:bold}#conLcd.rep #conSay{color:#fff}#conRep{display:flex;align-items:center;gap:9px;margin-top:1px;max-width:340px;font-size:14px;line-height:17px;color:#a8f5bd}#conRep div{flex:1;height:6px;background:#1d3a24}#conRep[hidden]{display:none}#conRep i{display:block;height:100%;width:0;background:#5dff8a}',
    /* the key-up alert lies over the lower part: in the flow it would push the talk button down */
    '.con2 .window{position:relative}.con2 #kaBanner{position:absolute;left:8px;right:8px;bottom:78px;z-index:30;margin:0;box-shadow:0 0 0 2px #000}.con2 #conBar .tool.am{border-color:#ffb020 #a06000 #a06000 #ffb020}.con2 #conBar .tool.am svg{color:#c47800}.night #conBar .tool.am svg{color:#ffb020}',
    '.con2 .lamp{display:inline-block;flex:0 0 auto;width:13px;height:13px;margin-right:6px;border:1px solid #000;border-radius:50%;background:#3b3b3b;vertical-align:-2px}.con2 .on.am>.lamp{background:#ffb020;box-shadow:0 0 7px #ffb020}.con2 .statusbar{align-items:stretch}.con2 .statusbar .vu{width:120px;height:auto;margin:0!important;flex:0 0 auto}.con2 .vu::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 8px,#000 8px 10px)}',
    /* a wide window shows the messages beside the log; a small one is one column, with the people in a tab */
    '.con2.conwide #conTabs [data-c=cmd]{display:none}.con2.conwide #conMsg{display:flex!important;flex:0 1 34%!important}.con2:not(.consmall) #conTabs [data-c=people]{display:none}.con2.consmall .window .body{grid-template-columns:minmax(0,1fr)}.con2.consmall #conBar,.con2.consmall #conLcd{grid-column:1}.con2.consmall #conRight{display:none}.con2.consmall #consoleGrid{grid-template-columns:repeat(3,minmax(0,1fr))!important}',
    '.con2.continy #consoleGrid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.con2.continy #conBar .opt,.con2.continy #conClock div,.con2.continy #conSay{display:none}.con2.continy #conClock b{font-size:18px}.con2.continy.hasphone #conClock,.con2.continy.haslinks #conClock{display:none}.con2 #phoneBack{background:#ffb020;color:#000}.con2 .acts [hidden]{display:none}.onphone #spkRow button{opacity:.5}.con2.continy #conLcd .acts{width:164px}.con2.continy #conLcd #rx.on{font-size:15px}.con2.conlow .window .body{gap:4px 8px;padding:4px 8px 2px}.con2.conlow #conLcd{height:72px}.con2.conlow #conLcd #aslLinks{max-height:17px}.con2.conlow #conCh{padding:4px;max-height:148px}.con2.conlow #consoleGrid{gap:4px!important}.con2.conlow #conPages{padding:5px}'
  ].join('\n'); document.head.appendChild(css);

  /* ---- move the panels ---- */
  var body = document.querySelector('.window .body'), oldL = body.querySelector('.left'), oldR = body.querySelector('.right'), hid = el('div'); hid.hidden = true;
  ['grizBtn', 'netHolden', 'leftStack', 'chatBox', 'tgsearch'].forEach($);      // found now: they move before the new boxes are in the page
  var I = { replay: 'M12 5V1L6 6l6 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z', home: 'M12 2 1 12h3v10h6v-7h4v7h6V12h3z', link: 'M9 7H6a5 5 0 0 0 0 10h3v-3H6a2 2 0 0 1 0-4h3zm6 0h3a5 5 0 0 1 0 10h-3v-3h3a2 2 0 0 0 0-4h-3zM8 10.5h8v3H8z', find: 'M10 2a8 8 0 1 0 4.9 14.3L20.6 22 22 20.6l-5.7-5.7A8 8 0 0 0 10 2zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z', map: 'M9 3 2 6v15l7-3 6 3 7-3V3l-7 3zm1 3.2 4 2v9.6l-4-2z', phone: 'M6.6 2 3 4.2c-.8 5 1.6 9.600 4.800 12.800S15.600 21.800 20.600 21l2-3.700-5-3.300-2.700 2.200c-2.700-1.200-5-3.500-6.200-6.200l2.200-2.700z' };
  function tool(k, text, tip, f, cls) { var b = el('button', 'tool' + (cls || '')); b.type = 'button'; b.title = tip; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + I[k] + '"/></svg>'; b.appendChild(el('span', '', text)); b.onclick = function () { this.blur(); f(); }; return b; }

  var bar = el('div'); bar.id = 'conBar'; bar.appendChild($('ptt'));                  // the page's own talk button, moved: there is only one
  var home = tool('home', 'HOLDEN', 'Back to the family channel', function () { $('netHolden').click(); }); home.id = 'conHome'; bar.appendChild(home);
  var links = tool('link', 'Links', 'Link repeaters', function () { $('grizBtn').click(); }); links.id = 'conGriz'; bar.appendChild(links);
  bar.appendChild(tool('find', 'Find', 'Find a channel or node', function () { show('find', true); $('tgsearch').focus(); }));
  bar.appendChild(tool('map', 'Heard', 'Last heard and the map, in their own window', function () { document.querySelector('.mi[data-a=monitor]').click(); }, ' opt'));
  var C = window.DmrCalls, rep = tool('replay', 'Replay', 'Hear the last call again', function () { var l = C.last(); if (C.playing()) C.stop(); else if (l) C.play(l.id); }); rep.id = 'conReplay'; bar.appendChild(rep);
  var phone = tool('phone', 'Phone', 'Open Holden Phone. The radio holds until you are back.', function () { dmrPhone.go(); }); phone.id = 'conPhone'; phone.style.display = 'none'; bar.appendChild(phone);
  $('spkRow').style.marginTop = ''; bar.appendChild($('spkRow'));
  var clk = el('div'), clkT = el('b'), clkD = el('div'); clk.id = 'conClock'; clk.appendChild(clkT); clk.appendChild(clkD); bar.appendChild(clk);

  var lcd = el('div'), lm = el('div', 'main'), r1 = el('div', 'r1'), name = el('span'), out = el('div'), say = el('div'), acts = el('div', 'acts'); lcd.id = 'conLcd'; name.id = 'conName'; out.id = 'conOut'; say.id = 'conSay'; out.setAttribute('role', 'status');
  r1.appendChild(name); r1.appendChild($('rx')); lm.appendChild(r1); var rbar = el('div'), rfill = el('i'); var rtime = el('span'), rtrack = el('div'); rbar.id = 'conRep'; rbar.hidden = true; rbar.setAttribute('aria-hidden', 'true'); rtrack.appendChild(rfill); rbar.appendChild(rtrack); rbar.appendChild(rtime); lm.appendChild(out); lm.appendChild(rbar); lm.appendChild($('ptthint')); lm.appendChild($('aslLinks')); lm.appendChild($('patchBanner'));
  $('disconnectBtn').style.cssText = $('netBtn').style.cssText = ''; acts.appendChild($('disconnectBtn')); acts.appendChild($('netBtn')); $('phoneBack').style.cssText = ''; acts.appendChild($('phoneBack')); lcd.appendChild(lm); lcd.appendChild(say); lcd.appendChild(acts);

  var ch = el('div'), cfg = $('consoleGrid').nextElementSibling; ch.id = 'conCh'; ch.appendChild($('consoleGrid')); hid.appendChild(cfg);

  var work = el('div'), tabs = el('div', 'tabstrip'), pages = el('div', 'raised'), P = {}; work.id = 'conWork'; tabs.id = 'conTabs'; tabs.setAttribute('role', 'tablist'); pages.id = 'conPages';
  [['log', 'Call log'], ['find', 'Find'], ['people', 'People'], ['cmd', 'Messages']].forEach(function (d) { var t = el('div', 'tab', d[1]); t.dataset.c = d[0]; t.tabIndex = 0; t.setAttribute('role', 'tab'); t.onclick = function () { show(d[0], true); }; t.onkeydown = function (e) { if (e.key === 'Enter') show(d[0], true); }; tabs.appendChild(t); P[d[0]] = el('div'); pages.appendChild(P[d[0]]); });
  P.people.id = 'conPeople'; P.cmd.id = 'conMsg'; P.cmd.appendChild($('chatBox'));
  P.find.appendChild(oldL.querySelector('.netrow')); P.find.appendChild($('tgsearch')); P.find.appendChild($('tglist'));
  var log = el('div', 'list sunken'), tbl = el('table'), hd = el('tr'), tb = el('tbody'), empty = el('p'), flt = el('div'), F = {}; log.id = 'conLog'; flt.id = 'conFlt';
  [['all', 'All'], ['fam', 'HOLDEN'], ['miss', 'Missed']].forEach(function (d) { var b = el('button', '', d[1]); b.type = 'button'; b.onclick = function () { pick(d[0]); }; F[d[0]] = b; flt.appendChild(b); }); P.log.appendChild(flt);
  var wipe = el('button', '', 'Clear'); wipe.type = 'button'; wipe.id = 'conWipe'; wipe.onclick = function () { if (undo) C.unwipe(); else C.wipe(); filt = undo || filt !== 'miss' ? filt : 'all'; log.scrollTop = 0; drawLog(); }; flt.appendChild(wipe);
  ['', 'Time', 'Channel', 'Call', 'Name', 'Town', 'Length'].forEach(function (h) { hd.appendChild(el('th', '', h)); });
  var th = el('thead'); th.appendChild(hd); tbl.appendChild(th); tbl.appendChild(tb); log.appendChild(tbl); log.appendChild(empty); P.log.appendChild(log); work.appendChild(tabs); work.appendChild(pages);

  var right = el('div'), link = el('div'), lr = el('div', 'rowf'), lt = el('span'), ppl = el('div'), corb = el('div'), pin = el('div', 'in'); right.id = 'conRight'; link.id = 'conLink'; ppl.id = 'conPpl'; link.style.display = 'none'; corb.id = 'conCorbett';
  lt.appendChild(el('i', 'lamp')); lt.appendChild(document.createTextNode('')); lr.appendChild(lt); lr.appendChild($('grizBtn')); link.appendChild(el('div', 'conhead', 'Linked repeaters')); link.appendChild(lr); ppl.appendChild(el('div', 'conhead', 'People')); ppl.appendChild(pin); right.appendChild(link); right.appendChild(corb); right.appendChild(ppl);     // conCorbett: room for the Corbett status box (12-26), hidden while it is empty

  hid.appendChild(oldL); hid.appendChild(oldR); [bar, lcd, ch, work, right, hid].forEach(function (e) { body.appendChild(e); });     // the old boxes keep "On air now" and "Last", which the page still writes
  $('rxvu').style.marginTop = ''; $('sTg').parentNode.insertBefore($('rxvu'), $('sTg'));

  /* ---- tabs and window sizes ---- */
  var cur = 'log'; try { cur = localStorage.getItem('dmr_contab') || 'log'; } catch (e) {} if (!P[cur]) cur = 'log';
  function show(t, save) { cur = t; if (save) try { localStorage.setItem('dmr_contab', t); } catch (e) {}
    var c = root.classList, s = t === 'cmd' && c.contains('conwide') ? 'log' : t === 'people' && !c.contains('consmall') ? 'log' : t;
    [].forEach.call(tabs.children, function (e) { var on = e.dataset.c === s; e.classList.toggle('on', on); e.setAttribute('aria-selected', String(on)); if (on) e.classList.remove('new'); }); for (var k in P) P[k].classList.toggle('on', k === s); }
  function fit() { var z = parseFloat(root.style.getPropertyValue('--z')) || 1, w = innerWidth / z, h = innerHeight / z, c = root.classList;
    c.toggle('consmall', w < 1000); c.toggle('continy', w < 700); c.toggle('conwide', w >= 1240); c.toggle('conlow', h < 640);
    var home = w < 1000 ? P.people : pin; if ($('leftStack').parentNode !== home) home.appendChild($('leftStack')); show(cur); }
  window.conShow = function (t) { show(t); };
  addEventListener('resize', fit); new MutationObserver(fit).observe(root, { attributes: true, attributeFilter: ['style'] });
  function see(node, f, o) { new MutationObserver(f).observe(node, o || { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled'] }); }
  see($('chatlog'), function () { if (!root.classList.contains('conwide') && cur !== 'cmd') tabs.lastChild.classList.add('new'); }, { childList: true });
  $('tgsearch').addEventListener('focus', function () { if (cur !== 'find') show('find'); }); $('chatin').addEventListener('focus', function () { if (!root.classList.contains('conwide') && cur !== 'cmd') show('cmd'); });

  /* ---- display and lamps: read from what the page already shows ---- */
  function set(e, t) { if (e.textContent !== t) e.textContent = t; }
  function now() { try { return dmrNow(); } catch (e) { return { name: '', heard: null, say: '' }; } }      // the page's module isn't there yet on the first call
  function short() { return now().name || $('curTgName').textContent; }
  function paint() {
    var num = $('sTg').textContent, net = $('sNet').textContent, up = /\bok\b/.test($('cdot').className), node = /^(Node|Reflector) \d/.test(num), none = /^(Not |TG -|-)/.test(num) || num === 'TG 4000' || num === 'TG 0', asl = /^AllStar/i.test(net), n = now(), dis = $('ptt').disabled, ph = false, has = false, tx = $('ptt').classList.contains('tx'), rx = $('rx').classList.contains('on'), h = n.heard;
    try { ph = dmrPhone.on(); has = dmrPhone.has(); } catch (e) {}
    phone.style.display = has ? '' : 'none'; phone.classList.toggle('am', ph); root.classList.toggle('hasphone', has);
    var rp = C.playing(); set(name, rp ? 'REPLAY' : none ? 'No channel' : short()); name.title = $('curTgName').textContent;
    var o = !up ? 'Not online' : none ? 'Pick a channel' : (dis ? 'Listen only, on ' : asl ? 'Your voice goes to this node and all it is linked to: ' : 'Your voice goes to ') + (node ? (asl ? '' : (/^R/.test(num) ? 'this reflector: ' : 'this node: ')) + num : net + ' ' + num);
    if (rp) { o = (rp.wait && !rp.row.n ? 'Getting the recording. ' : 'Playing. ') + 'Press Stop to end it.'; rfill.style.width = Math.min(100, rp.at / rp.len * 100) + '%'; set(rtime, mmss(rp.at) + ' of ' + mmss(rp.len)); } rbar.hidden = !rp; lcd.classList.toggle('rep', !!rp);
    set(out, o); lcd.classList.toggle('held', $('ptthint').classList.contains('held')); out.classList.toggle('am', up && node && !rp);
    $('rx').classList.toggle('idle', !rx); var last = h ? 'Last: ' + h.w + (h.n ? ' ' + h.n : '') + ', ' + when(h.t) : ''; if (rp) last = (rp.row.me ? 'You' : (rp.row.call || 'Unknown') + (rp.row.name ? ' ' + rp.row.name : '')) + ', ' + rp.row.ch + ', ' + when(rp.row.t); if ($('rx').dataset.last !== last) $('rx').dataset.last = last;
    set(say, tx ? 'TALKING' : ph ? 'ON THE PHONE' : rx ? 'RECEIVING' : rp ? 'PLAYING' : !up ? 'NOT READY' : none ? '' : lcd.classList.contains('held') ? 'WAIT' : dis ? 'LISTENING' : 'READY'); lcd.classList.toggle('tx', tx); lcd.classList.toggle('rx', rx && !tx && !ph); lcd.classList.toggle('warn', !tx && (!rx || ph) && (!up || lcd.classList.contains('held')));
    home.style.display = $('netHolden').style.display; home.disabled = /^HOLDEN/i.test(net) && num === 'TG 33611';
    var g = $('grizBtn').style.display === 'none'; links.style.display = g ? 'none' : ''; link.style.display = g ? 'none' : ''; root.classList.toggle('haslinks', !g); var held = false; try { held = !!(window.HoldenGriz && HoldenGriz.linked && HoldenGriz.linked()); } catch (e) {}
    /* closing the link card gives the keyboard back to the button he can see */
    if (root.classList.contains('consmall')) links.setAttribute('data-fk', 'griz'); else links.removeAttribute('data-fk');
    links.classList.toggle('am', held); links.title = held ? 'Repeaters are linked. Click to see or unlink them.' : 'Link repeaters'; var al = $('aslLinks').textContent; if ($('aslLinks').title !== al) $('aslLinks').title = al;
    lt.className = held ? 'on am' : ''; if (lt.lastChild.data !== (held ? 'Repeaters linked' : 'Open to check')) lt.lastChild.data = held ? 'Repeaters linked' : 'Open to check';
  }
  ['curTgName', 'sTg', 'sNet', 'cdot', 'ptt', 'netHolden', 'grizBtn', 'miPhone', 'phoneBack'].forEach(function (i) { see($(i), paint); }); see($('ptthint'), paint); setInterval(paint, 5000);
  function tick() { var d = new Date(); set(clkT, d.toLocaleTimeString('en-US', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' })); set(clkD, d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(/,/g, '') + '   ' + d.toISOString().slice(11, 16) + ' UTC'); }
  tick(); setInterval(tick, 1000);

  /* ---- call log: calls.js keeps it, this draws it ---- */
  var hmF = new Intl.DateTimeFormat('en-US', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }), wdF = new Intl.DateTimeFormat('en-US', { weekday: 'short' }), whens = {}, whenDay = '';      // made once: 400 new formatters per redraw would cut the sound
  function when(t) { var n = new Date().toDateString(); if (n !== whenDay) { whenDay = n; whens = {}; } return whens[t] || (whens[t] = (new Date(t).toDateString() === n ? '' : wdF.format(t) + ' ') + hmF.format(t)); }
  function mmss(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function fam(r) { return r.net === 'holden' || (r.net === 'tgif' && r.tg === 33611); }
  var filt = 'all', undo = false, repT = null, drawn = {};
  function pick(f) { filt = f; if (f === 'miss') { C.seen(); C.pull(); } log.scrollTop = 0; drawLog(); }
  function cell(tr, i, t) { var c = tr.children[i]; if (c.textContent !== t) c.textContent = t; }
  function drawLog() {
    var p = C.playing(), live = C.live(), miss = {}, n = C.missedCount(), list; C.missed().forEach(function (r) { miss[r.id] = 1; });
    var all = C.rows().filter(C.shown), cut = C.wiped(); undo = !!cut && !all.length;          // until the next call comes in, the same button brings the list back
    set(wipe, undo ? 'Undo clear' : 'Clear'); wipe.disabled = !undo && !all.length; wipe.title = undo ? 'Show the calls again' : 'Take these calls off the list. The HOLDEN recordings are kept.';
    list = all.filter(function (r) { return filt === 'all' || (filt === 'fam' ? fam(r) : r.sn || miss[r.id]); }).slice(0, 200);
    for (var k in F) F[k].setAttribute('aria-pressed', String(k === filt)); set(F.miss, n ? 'Missed ' + n : 'Missed'); F.miss.classList.toggle('am', n > 0); F.miss.title = 'Calls on the HOLDEN channels that this app did not play for you, and you have not talked there since';
    var tab = tabs.firstChild; set(tab, n ? 'Call log, ' + n + ' missed' : 'Call log'); tab.classList.toggle('miss', n > 0);
    /* rows are kept and only changed where they differ: a button under the mouse must not be replaced */
    var keep = {}; list.forEach(function (r, i) {
      var tr = drawn[r.id]; keep[r.id] = 1;
      if (!tr) { tr = drawn[r.id] = el('tr'); for (var q = 0; q < 7; q++) tr.appendChild(el('td')); var b = el('button', 'pl'); b.type = 'button'; tr.firstChild.appendChild(b);
        b.onclick = function () { var x = C.playing(); if (x && x.id === r.id) C.stop(); else C.play(r.id); this.blur(); }; b.ondblclick = function (e) { e.stopPropagation(); };
        tr.ondblclick = function () { if (r.tg) dmrGoto(r.net, r.tg); }; }
      var on = !!(p && p.id === r.id), can = C.canReplay(r), b2 = tr.firstChild.firstChild, word = on ? 'Stop' : 'Play the call of ' + (r.me ? 'you' : r.call || 'an unknown caller') + ', ' + when(r.t);
      b2.style.visibility = can || on ? '' : 'hidden'; set(b2, on ? '\u25A0' : '\u25B6'); if (b2.title !== word) { b2.title = word; b2.setAttribute('aria-label', word); }
      cell(tr, 1, when(r.t)); cell(tr, 2, r.ch); var my = C.mine(r), tn = my ? '' : r.town; cell(tr, 3, my ? 'You' : r.call || (r.tg ? 'Unknown' : '')); cell(tr, 4, my ? '' : r.name); cell(tr, 5, tn); if (tr.children[5].title !== tn) tr.children[5].title = tn; cell(tr, 6, r === live ? 'now' : on ? 'playing' : r.s ? mmss(r.s) : '');
      var cl = r === live ? 'live' : on ? 'on' : miss[r.id] ? 'ms' : ''; if (tr.className !== cl) tr.className = cl; var tip = r.tg ? 'Double-click to go to ' + r.ch : ''; if (tr.title !== tip) tr.title = tip;
      if (tb.children[i] !== tr) tb.insertBefore(tr, tb.children[i] || null); });
    for (var id in drawn) if (!keep[id]) { drawn[id].remove(); delete drawn[id]; }
    empty.hidden = list.length > 0; set(empty, filt === 'miss' ? { ok: 'No missed calls on the HOLDEN channels.', off: 'None heard here. Calls while this app was closed are not listed.', wait: 'None heard here. The recordings cannot be reached right now, so calls while this app was closed may be missing.' }[C.known()] : undo ? 'Cleared at ' + when(cut) + '. New calls show here.' : 'Calls show here as they happen.');
    var l = C.last(); rep.disabled = !p && !l; set(rep.lastChild, p ? 'Stop' : 'Replay'); rep.classList.toggle('am', !!p); rep.title = p ? 'Stop the replay' : l ? 'Hear the last call again: ' + (l.call || 'unknown') + ', ' + when(l.t) : 'No call to play yet';
    if (p && !repT) repT = setInterval(paint, 250); else if (!p && repT) { clearInterval(repT); repT = null; } paint();
  }
  see($('rx'), paint); C.on(drawLog); drawLog();
  fit(); paint();
})();
