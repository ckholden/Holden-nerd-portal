/* The new HoldenRadio look for phone, tablet and web (12-25, Christian picked layout A). It only moves the pieces that are already in
   index.html, restyles them and adds a few buttons that call the page's own functions. It never sends anything itself and changes no
   talk, connect or switching code. More > Classic look brings the old arrangement back on this device.
   Runs AFTER the page's script (it uses its functions and variables by name). */
(function () {
  'use strict';
  var classic = false, de = document.documentElement; try { classic = localStorage.getItem('hd2_look') === 'classic'; } catch (e) {}
  function el(tag, id, text) { var e = document.createElement(tag); if (id) e.id = id; if (text) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }
  function set(e, t) { if (e.textContent !== t) e.textContent = t; }

  /* one tap there, one tap back. Not while talking: it reloads the page */
  var lk = el('button', 'lalook'); lk.className = 'b'; lk.textContent = classic ? 'Use the new look' : 'Use the classic look';
  lk.onclick = function () { if (ptt || micWait) { toast('Let go of talk first'); return; } try { if (classic) localStorage.removeItem('hd2_look'); else localStorage.setItem('hd2_look', 'classic'); } catch (e) {} location.reload(); };
  lk.style.cssText = 'display:block;width:100%;min-height:48px;margin:0 0 12px'; $('settings').parentNode.insertBefore(lk, $('settings'));
  if (classic) return;
  de.classList.add('la');

  var css = el('style'); css.textContent = [
    '.la{--pt:206px;--gap:0px}@media (max-height:759px){.la{--pt:168px}}@media (max-height:639px){.la{--pt:122px}}@media (min-height:1000px){.la{--pt:320px}}.la body{--dk:calc(var(--pt) + 128px);scrollbar-color:var(--bd2) transparent}',
    /* header */
    '.la .hdr .logo{display:none}.la body .hdr .nm{position:static;width:auto;height:auto;overflow:visible;clip:auto;font-size:20px}.la .hdr .who{display:flex;align-items:center;gap:8px;font-size:15px}.la .hdr .who>div{order:2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.la #connpill{border:0;background:none;padding:0}.la #connpill.ok #status{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.la body #volbtn{display:grid!important}',
    /* you're on */
    '.la #whatsnew,.la .chnav,.la .chan .help,.la .pkcue,.la #findbtn{display:none!important}.la #latop{display:flex;flex-direction:column}.la #latop>*{flex:none}',
    '.la body .chan{display:flex;align-items:center;gap:6px;min-height:92px;padding:8px 8px 8px 14px;margin:0 0 10px;border:2px solid var(--sky);border-radius:16px;background:#17304c}.la body #chanpick{text-align:left;padding:0;min-height:56px}.la body #chanpick .k{display:block;font-size:0;line-height:20px;letter-spacing:0}.la #chanpick .k::after{content:"You\\2019re on";font-size:15px;font-weight:500;letter-spacing:0}.la body #channame{font-size:clamp(21px,5.8vw,25px);line-height:1.12}.la body #chanpick .chl,.la body #chanpick #chanbanner{font:500 15px/1.3 var(--sans);color:var(--mut);margin:0}',
    '.la body #starbtn{flex:none;width:44px;height:44px;border:0;background:none;font-size:24px}#lago{flex:none;min-width:92px;min-height:56px;padding:4px 10px;border:1px solid var(--bd2);border-radius:14px;background:var(--panel2);font-weight:700;font-size:17px;line-height:1.2}#lago span{display:block;font-weight:500;font-size:15px;color:var(--mut)}',
    /* your link */
    '.la body #gzpc{margin:0;padding:0}.la #gzpc .gzgo{margin:0 0 10px;min-height:60px;border:1px dashed var(--bd2);border-radius:14px;background:none;padding:8px 14px}.la #gzpc .gzgo b{font-size:17px}.la #gzpc.held .gzgo{border:2px solid var(--amber)}.la #gzpc.held .gzgo b{color:var(--amber)}',
    /* last heard */
    '.la body #rx,.la body #rx.on{order:1;margin:0 0 10px;padding:10px 14px;border:0;border-radius:14px;background:var(--panel);min-height:92px}.la body #rx .k{position:static;display:block;padding:0;background:none;font-size:0;line-height:0}.la body #rxrows{display:block;min-height:72px}.la body #rx .w{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;margin:0}.la body #rx .s,.la body #rx .tap{display:none}.la .rxr{font-size:17px}.la .rxr .a{font-size:15px}.la .rxr.live .n,.la .rxr.live .a{color:var(--amber)}',
    '.la body #alertprompt{order:1}.la .netrow{order:2}.la #favs,.la #tghead,.la #scanbtn,.la #tgsection,.la #volrow{order:3}',
    /* the talk dock: fixed place, fixed height, whatever loads above it */
    '#ladock{position:fixed;left:var(--dl,16px);width:var(--dw,calc(100% - 32px));bottom:var(--tbb,calc(var(--tabh) + var(--sab)));height:var(--dk);z-index:6;background:var(--bg);display:flex;flex-direction:column;padding-bottom:8px}',
    '#laout{flex:0 0 32px;line-height:32px;text-align:center;font-size:16px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#laout b{color:var(--tx);font-weight:700}#laout.am b{color:var(--amber)}',
    '.la body .pttdock{position:relative;bottom:auto;z-index:auto;background:none;padding:0;margin:0;display:grid;grid-template-rows:var(--pt) 24px;flex:0 0 calc(var(--pt) + 24px);min-height:0}.la body #ptt{grid-area:1/1;align-self:stretch;height:var(--pt);min-height:0;max-height:none;border-width:4px;border-radius:30px}.la body #ptt svg{width:42px;height:42px}.la body #ptt .big{font-size:clamp(24px,7.6vw,32px);letter-spacing:1px}.la body #ptt .sm{font-size:17px}.la body #onair,.la body #ptthint{grid-area:2/1;margin:0;text-align:center;font-size:14px;height:18px;line-height:18px;align-self:start;overflow:hidden;white-space:nowrap}.la body .pttdock .meter{grid-area:2/1;align-self:end;height:4px;margin:0 24px}.la #onair:not(:empty)~#ptthint{display:none!important}',
    '.la body #quick{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0;flex:0 0 60px}.la .qb{height:60px;border-radius:14px;padding:2px 4px}.la #qmore{display:none}.la .qb .qn{font-size:15px}.la .qb .qs{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.la .qb.active{border-width:2px}',
    '.la body.ph.ontalk .wrap{display:block;min-height:0;padding-bottom:calc(var(--dk) + var(--tabh) + var(--sab) + 12px)}.la body.lisonly{--pt:0px}.la body.lisonly #laout{visibility:hidden}',
    /* room: what belongs elsewhere leaves the talk screen */
    '.la body:has(#tabbar:not([hidden])):not(.laset) #install,.la body:has(#tabbar:not([hidden])):not(.laset) #iostip{display:none!important}.la .who:has(#connpill:not(.ok)) #me{display:none}.la #nodedc.off{display:none}#ladock{box-shadow:0 -8px 8px var(--bg)}@media (max-width:359px){.la #starbtn{display:none}.la body #channame{font-size:23px}#lago{min-width:84px}.la .qb{padding:2px 1px}.la .qb .qn{font-size:14px;font-weight:700}#laout{font-size:15px}.la #connpill #status{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}}',
    /* tabs */
    '.la #tb-help{display:none}.la .tab.on{color:#fff}.la .tab{font-size:14px}#lahelp{display:block;width:100%;min-height:52px;margin:0 0 10px;text-align:left}.la body.ph:not(.desk) #find{bottom:var(--tbb,70px);z-index:29}.la #fdclose,.la body:not(.srch) #fdback{display:none}',
    '.la #picker #nettoggle[class]{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:0 0 12px;padding:0;overflow:visible}.la #picker #nettoggle.n2{grid-template-columns:1fr 1fr}.la #picker #nettoggle[class]>.fav{min-width:0;min-height:44px;padding:0 2px;font-size:clamp(14px,4.1vw,16px)}',
    /* tablet and computer: talk on the left and always there, the rest on the right */
    '.la body.desk{overflow-y:scroll}.la body.desk .hdr .in,.la body.desk .wrap{max-width:1360px}.la body.desk .wrap{grid-template-columns:minmax(0,46%) minmax(0,1fr);column-gap:20px;padding-bottom:20px}.la body.desk #tab-talk{position:sticky;top:calc(var(--hdrh,66px) + 10px);align-self:start}.la body.desk #latop{height:calc(100vh - var(--lt,76px) - var(--dk) - 16px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--bd2) transparent}.la body.desk #ladock{bottom:8px}',
    '.la body.desk .tabbar .in{gap:6px}.la body.desk .tab{min-height:44px;font-size:15px;border:1px solid var(--bd);background:var(--panel);padding:4px 6px}.la body.desk .tab.on{background:var(--sky);border-color:var(--sky);color:#0b1622}.la body.desk .tab.on::before{display:none}.la body.desk .tab .badge{color:#fff}@media (max-width:999px){.la body.desk .tab svg{display:none}}',
    '.la body.desk #find,.la body.desk #griz{left:var(--fl);right:var(--fr);top:var(--hdrh,66px);z-index:15}.la body.desk .fdtop{padding-top:10px}.la body.desk .fdtop>*,.la body.desk #fdlist{max-width:none}@media (min-width:1100px){.la body.desk .wrap{grid-template-columns:minmax(0,440px) minmax(0,1fr)}}',
    '.la body.desk .wrap>#offbanner,.la body.desk .wrap>#updnotice,.la body.desk .wrap>#listenBanner{grid-column:1}',
    '.la body.pc #rxrows{display:none}.la body.pc #rx .w{position:static;width:auto;height:auto;clip:auto;overflow:visible;white-space:normal;font-size:19px}.la body.pc #rx .s{display:block;font-size:15px}.la body.pc #rx .k{font-size:14px;line-height:18px}',
    '.la body.pc .hdr{padding:8px 16px}.la body.pc .hdr .who,.la body.pc .qb .qs,.la body.pc .rxr .a{font-size:15px}.la body.pc #nettoggle{order:2}'
  ].join('\n'); document.head.appendChild(css);

  /* the computer layout had 11 to 13 px print: nothing under 14 in this look */
  [].forEach.call(document.styleSheets, function (sh) { try { [].forEach.call(sh.cssRules, function walk(q) { if (q.cssRules && q.cssRules.length) [].forEach.call(q.cssRules, walk); var f = q.style && q.style.fontSize; if (/px$/.test(f || '') && parseFloat(f) > 0 && parseFloat(f) < 14) q.style.fontSize = '14px'; }); } catch (e) {} });

  /* ---- talk screen: everything above the talk button scrolls, the button and the four channels stay ---- */
  var talk = $('tab-talk'), top = el('div', 'latop'), dock = el('div', 'ladock'), out = el('div', 'laout'), pd = talk.querySelector('.pttdock'), quick = $('quick');
  dock.appendChild(out); while (talk.firstChild) top.appendChild(talk.firstChild); dock.appendChild(pd); dock.appendChild(quick); talk.appendChild(top); talk.appendChild(dock);
  [2, 3].forEach(function (i) { var b = el('button', 'qb' + i); b.className = 'qb'; b.onclick = function () { quickTap(i); }; quick.insertBefore(b, $('qmore')); });
  var go = el('button', 'lago'); $('chancard').insertBefore(go, $('chnext')); $('chancard').after($('gzpc'));
  var FAM = 33611, goAt = 0, goKey = '', upWas = null;
  function away() { return myNets.indexOf('holden') >= 0 && !(curNet === 'holden' && Number(curTG) === FAM); }
  go.onclick = function () { if (Date.now() - goAt < 600) return; if (away()) chanGo('holden', FAM); else if (pcMode && deskOn) openFind(); else openPicker(); };      // the label just changed under the finger: that tap was for the old one

  /* ---- four quick channels instead of two. Three and four start as the two repeaters he uses, or the next channels of the list ---- */
  function dflt() { var d = quickDefaults(), more = [], has = function (c) { return d.concat(more).some(function (x) { return x.net === c.net && x.tg === c.tg; }); };
    var add = function (c) { if (more.length < 2 && netOpen(c.net) && !has(c)) more.push(c); };
    if (myNets.indexOf('asl') >= 0) { add({ net: 'asl', tg: 551583 }); add({ net: 'asl', tg: 27584 }); }
    [['tgif', 33611], ['holden', 9990], ['tgif', 9990], ['bm', 3141]].forEach(function (c) { add({ net: c[0], tg: c[1] }); }); return d.concat(more); }
  quickSlots = function () { var s = quickSaved(), d = dflt(); return [0, 1, 2, 3].map(function (i) { return chanOk(s[i]) ? { net: s[i].net, tg: s[i].tg, mine: true } : d[i]; }).filter(Boolean); };
  quickSave = function (i, c) { var s = quickSaved(); s = [0, 1, 2, 3].map(function (k) { return k === i ? c : chanOk(s[k]) ? s[k] : null; }); try { localStorage.setItem(QUICK_KEY, JSON.stringify(s)); } catch (e) {} };
  /* "K7RPT 147.04 Grizzly Mtn, Prineville (repeater)" is Grizzly 147.04 to him; the full name stays in the channel list */
  function brief(net, n) { var m = net === 'asl' && /(\d{2,3}\.\d+)\s+([A-Z][\w.' ]*?)(?: Mtn)?(?:,.*)?(?:\s*\(.*)?$/.exec(n); return m ? [m[2], m[1]] : null; }
  function shortNames() { var n4 = quickSlots().length; [2, 3].forEach(function (k) { $('qb' + k).style.visibility = k < n4 ? '' : 'hidden'; }); quickSlots().forEach(function (q, k) { var n = $('qb' + k) && $('qb' + k).querySelector('.qn'), s = n && n.nextSibling, m; if (!n) return; m = q.net === 'holden' ? (q.tg === FAM ? ['HOLDEN', 'Family'] : [n.textContent.replace(/^HOLDEN (?=\S)/, ''), s.textContent]) : brief(q.net, n.textContent); if (m) { n.textContent = m[0]; s.textContent = m[1]; } }); }

  /* ---- what the page's own painting does, plus ours ---- */
  function paint() {
    var a = away(), k = a + ':' + curNet + ':' + curTG; if (k !== goKey) { goKey = k; goAt = Date.now(); go.textContent = a ? 'Leave' : 'Change'; if (a) go.appendChild(el('span', '', 'to HOLDEN')); go.setAttribute('aria-label', a ? 'Leave, back to HOLDEN DMR' : 'Change channel'); }
    var up = !!(ws && ws.readyState === 1), none = !curTG || Number(curTG) === 4000, node = !!LINKNET[curNet], pat = document.body.classList.contains('patched'), nm = cleanName(curName()), b = brief(curNet, nm); if (b) nm = b.join(' '); set($('channame'), nm); $('channame').title = cleanName(curName()); nm = nm.replace(/\s*\([^)]*\)$/, '');
    if (myCall && $('me').textContent.slice(-myCall.length) === myCall) { $('me').title = $('me').textContent; set($('me'), myCall); } $('nodedc').classList.toggle('off', curTG > 0 && myNets.indexOf('holden') >= 0);
    if (up !== upWas) { upWas = up; rxRowsKey = ''; rxRows(); }
    var t = !up ? 'Not connected' : none ? 'No channel picked' : !netUp ? 'Waiting for the network' : nm + (curNet === 'asl' ? ' + all it links to' : node ? ' + everyone on it' : pat ? ' + the patch' : '');
    if (out.dataset.t !== t) { out.dataset.t = t; out.textContent = up && !none && netUp ? 'Goes out on ' : ''; out.appendChild(el('b', '', t)); } out.classList.toggle('am', up && !none && (node || pat));
    var h = false; try { h = !!(HoldenGriz.linked ? HoldenGriz.linked() : HoldenGriz.holding()); } catch (e) {} var gp = $('gzpc'); gp.classList.toggle('held', h);
    if (gp.querySelector('button') && HoldenGriz.may && !HoldenGriz.may(myCall)) gp.textContent = '';      // the link server said this account may not: the button goes away here too
  }
  function wrap(name, f) { var old = window[name]; window[name] = function () { var r = old.apply(this, arguments); try { f.apply(null, arguments); } catch (e) { if (window.console) console.error(e); } return r; }; }
  wrap('talkPaint', function () { shortNames(); paint(); }); wrap('showChannel', paint); wrap('renderPtt', paint); setInterval(paint, 5000);
  linkPc = function () { var d = $('gzpc'), on = !!window.HoldenGriz && HoldenGriz.allowed(myCall); if (on && !d.querySelector('button')) { d.textContent = ''; HoldenGriz.button(d, myCall, function (f) { return user.getIdToken(!!f); }); } if (!on) d.textContent = ''; d.hidden = !on; };

  /* ---- networks live in the channel picker on a phone or tablet, under the talk button's column on a computer ---- */
  var nt = $('nettoggle'), nrow = nt.parentNode;
  wrap('layoutApply', function () { if (pcMode) nrow.appendChild(nt); else $('pk-search').parentNode.insertBefore(nt, $('pk-search')); });

  /* ---- tabs: Talk, Find, Heard, Texts, More ---- */
  var tf = el('button', 'tb-find'); tf.className = 'tab'; tf.innerHTML = '<svg aria-hidden="true"><use href="#i-find"/></svg>Find'; tf.onclick = function () { if (FD.open) { if ($('fdq').value || FD.group) findBack(); } else openFind(); }; $('tb-heard').before(tf);
  $('tb-set').lastChild.data = 'More'; $('h-set').textContent = 'More'; var hb = el('button', 'lahelp', 'Help'); hb.className = 'b'; hb.onclick = function () { showTab('help'); }; lk.before(hb);
  function tabs() { var o = FD.open; tf.classList.toggle('on', o); if (o) tf.setAttribute('aria-current', 'page'); else tf.removeAttribute('aria-current');
    TABS.forEach(function (t) { var b = $('tb-' + t), on = !o && (t === curTab || t === 'set' && curTab === 'help'); if (b) { b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); } }); document.body.classList.toggle('laset', curTab === 'set' || curTab === 'help'); document.body.classList.toggle('srch', o && !!($('fdq').value || FD.group)); }
  wrap('showTab', function () { tabs(); place(); }); wrap('findPaint', tabs); wrap('closeFind', tabs);
  var find0 = openFind; openFind = function () { if (!pcMode || !deskOn) { find0(); return; } pcMode = false; try { find0(); } finally { pcMode = true; } };      // a wide computer window has room for Find beside Talk

  /* ---- a wide tablet gets the two columns a computer has ---- */
  deskApply = function () { var want = chromeOn() && window.innerWidth >= DESK_MIN_W; if (want === deskOn) return; closeFind(true); deskOn = want; document.body.classList.toggle('desk', want);
    var tb = $('tabbar'); if (want) $('desknav').appendChild(tb); else document.body.insertBefore(tb, $('tour')); showTab(want ? (curTab === 'talk' ? deskRight : curTab) : curTab, { keepScroll: true }); };
  function place() { var s = de.style, tb = $('tabbar'), r; if (!talk.offsetWidth) return; r = talk.getBoundingClientRect(); s.setProperty('--dl', r.left + 'px'); s.setProperty('--dw', r.width + 'px'); if (!deskOn && !tb.hidden) s.setProperty('--tbb', tb.offsetHeight + 'px');
    if (deskOn) { s.setProperty('--lt', r.top + 'px'); var w = $('main').getBoundingClientRect(); s.setProperty('--fl', r.right + 20 + 'px'); s.setProperty('--fr', Math.max(0, de.clientWidth - w.right + 16) + 'px'); } }
  wrap('renderChrome', place); wrap('renderConn', place); addEventListener('resize', place); if (window.ResizeObserver) { var ro = new ResizeObserver(place); ro.observe(talk); ro.observe($('tabbar')); }

  layoutApply(); deskPaint(); renderChrome(); talkPaint(); tabs(); place();
})();
