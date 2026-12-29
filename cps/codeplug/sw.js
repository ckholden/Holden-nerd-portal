/* Keeps the radio book's page files on the phone so it opens with no signal (2026-12-29).
   The radio data itself is saved by the page after sign-in, not here, and nothing here is private. */
var CACHE = 'radio-book-shell-v1';
var FILES = ['/cps/codeplug/', '/cps/portal-auth-cps.js', '/cps/codeplug/manifest.webmanifest', '/img/apple-touch-icon.png', '/img/favicon.svg'];
var LIBS = ['https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (u) { return new Request(u, { cache: 'reload' }); })
      .concat(LIBS.map(function (u) { return new Request(u, { mode: 'cors' }); })));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('radio-book-shell-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* Page files: try the network for up to 3 seconds, then use the saved copy (a truck often has one weak bar). */
function freshOrSaved(req, key) {
  return caches.open(CACHE).then(function (c) {
    return c.match(key).then(function (saved) {
      var net = fetch(req).then(function (r) {
        if (r.ok && !r.redirected) c.put(key, r.clone());
        return r;
      });
      if (!saved) return net;
      var wait = new Promise(function (ok) { setTimeout(function () { ok(saved); }, 3000); });
      return Promise.race([net.then(function (r) { return r.ok ? r : saved; }, function () { return saved; }), wait]);
    });
  });
}

/* The page asks "is everything saved?". Other pages on this site clear every saved file when they update, so put back
   whatever is missing, then answer true or false. */
self.addEventListener('message', function (e) {
  if (e.data !== 'check' || !e.ports[0]) return;
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FILES.concat(LIBS).map(function (u) {
      return c.match(u).then(function (r) { return r || c.add(new Request(u, { mode: 'cors' })); });
    }));
  }).then(function () { e.ports[0].postMessage(true); }, function () { e.ports[0].postMessage(false); }));
});

/* With one weak bar Google's sign-in check can hang for 30 seconds and the page stays blank. After 4 seconds call it
   "no network": the sign-in library then keeps the person signed in and the saved copy opens. */
function orGiveUp(req) {
  return Promise.race([fetch(req), new Promise(function (ok) { setTimeout(function () { ok(Response.error()); }, 4000); })]);
}

self.addEventListener('fetch', function (e) {
  if (/^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//.test(e.request.url)) { e.respondWith(orGiveUp(e.request)); return; }
  if (e.request.method !== 'GET') return;
  var u = new URL(e.request.url);
  if (LIBS.indexOf(u.href) >= 0) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(u.href).then(function (r) {
        return r || fetch(new Request(u.href, { mode: 'cors' })).then(function (n) { if (n.ok) c.put(u.href, n.clone()); return n; });
      });
    }));
  } else if (u.origin === location.origin) {
    var key = u.pathname === '/cps/codeplug/index.html' ? '/cps/codeplug/' : u.pathname;
    if (FILES.indexOf(key) >= 0) e.respondWith(freshOrSaved(e.request, key));
  }
});
