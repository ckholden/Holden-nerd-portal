/* Own channels (hd2.38), for the phone page (dmrptt/index.html) and the PC app (dmr/desktop/index.html): channels the server sends to
   one account only, hello.own = [{net, tg, name}]. This file checks them, keeps them in memory and puts them on top of the lists of the
   page. It never tunes and draws nothing.
   Kept on the device: only the numbers ("net:tg", localStorage hd2_own), never a name. They say which saved favorites, boxes and
   recent channels to leave out while the person who is signed in does not have that channel. */
(function (root) {
  'use strict';
  var NETS = ['tgif', 'bm', 'pnw', 'bctrbo', 'holden', 'el', 'ysf', 'asl'], NAME = /^[A-Za-z0-9 -]{1,16}$/, MAX = 8, KEY = 'hd2_own', KEEP = 40;
  /* where the server itself leaves a network that nobody uses (gw.py NET_DEFAULT_TG) */
  var IDLE = { tgif: 33611, bm: 4000, pnw: 4000, bctrbo: 4000, holden: 33611, el: 0, ysf: 0, asl: 0 };
  function id(net, tg) { return net + ':' + Number(tg); }
  /* the server's rules once more. nets = the networks this account has. A bad entry is left out, the others stay */
  function check(raw, nets) {
    var out = [], seen = {}; if (!Array.isArray(raw) || !Array.isArray(nets)) return out;
    raw.slice(0, MAX).forEach(function (e) {
      if (!e || typeof e !== 'object' || NETS.indexOf(e.net) < 0 || nets.indexOf(e.net) < 0) return;
      if (typeof e.tg !== 'number' || !Number.isInteger(e.tg) || e.tg < 1 || e.tg > 16777215) return;
      if (typeof e.name !== 'string' || !NAME.test(e.name) || !e.name.trim() || seen[id(e.net, e.tg)]) return;
      seen[id(e.net, e.tg)] = 1; out.push({ net: e.net, tg: e.tg, name: e.name.trim() }); });
    return out;
  }
  /* store = localStorage, or anything with getItem and setItem */
  function make(store) {
    var list = [], base = {}, marks = read();
    function read() { try { var a = JSON.parse(store.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }).slice(-KEEP) : []; } catch (e) { return []; } }
    function find(net, tg) { return list.filter(function (e) { return e.net === net && e.tg === Number(tg); })[0]; }
    function has(net, tg) { return !!find(net, tg); }
    function marked(net, tg) { return has(net, tg) || marks.indexOf(id(net, tg)) >= 0; }
    function hidden(net, tg) { return !has(net, tg) && marks.indexOf(id(net, tg)) >= 0; }
    function rows(net) { return list.filter(function (e) { return e.net === net; }).map(function (e) { return [e.name, e.tg]; }); }
    return {
      /* a hello, a sign-out (nothing) or another person. cats = the page's channel lists: a number that is in there anyway is
         everybody's, and is never left out for the next person. -> did anything change? */
      set: function (raw, nets, cats) {
        var was = JSON.stringify(list), n; list = check(raw, nets);
        if (list.length) { n = read(); list.forEach(function (e) { var k = id(e.net, e.tg), b = base[e.net] || (cats || {})[e.net] || [];
            if (n.indexOf(k) < 0 && !b.some(function (r) { return r[1] === e.tg; })) n.push(k); }); n = n.slice(-KEEP);
          if (JSON.stringify(n) !== JSON.stringify(marks)) { marks = n; try { store.setItem(KEY, JSON.stringify(n)); } catch (e) {} } }
        return JSON.stringify(list) !== was; },
      has: has, marked: marked, hidden: hidden, rows: rows, any: function () { return list.length > 0; }, all: function () { return list.slice(); },
      name: function (net, tg) { var e = find(net, tg); return e ? e.name : ''; },
      /* the page's channel lists with the own ones first, under MINE. fresh = the page just wrote a new list for that network */
      into: function (cats, fresh) { NETS.forEach(function (net) { var b;
        if (base[net] && net !== fresh) cats[net] = base[net];
        delete base[net]; b = cats[net]; if (!Array.isArray(b) || !rows(net).length) return;
        base[net] = b; cats[net] = [['\u2500 MINE \u2500', '#']].concat(rows(net), b.filter(function (r) { return r[1] === '#' || !has(net, r[1]); })); }); },
      /* a list of saved numbers: what to show, and what to save so that the ones left out are not lost */
      show: function (net, tgs) { return marks.length ? tgs.filter(function (t) { return !hidden(net, t); }) : tgs; },
      keep: function (net, tgs, old) { return marks.length && Array.isArray(old) ? tgs.concat(old.filter(function (t) { return hidden(net, t) && tgs.indexOf(t) < 0; })) : tgs; }
    };
  }
  root.HoldenOwn = { check: check, make: make, idle: function (net) { return IDLE.hasOwnProperty(net) ? IDLE[net] : 0; } };
})(typeof window !== 'undefined' ? window : globalThis);
