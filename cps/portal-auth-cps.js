// Codeplug tool (holdenportal.com/cps, was /878): page-local sign-in check.
// Narrower than the site-wide portal-auth.js on purpose: only the people who use these codeplugs.
// WHO is allowed is decided by the radio server (878api.py on .151), never here: no address belongs in this file.
// The server also checks every download and the radio data itself; this file only decides what the page shows.

var CPS_WHOAMI = 'https://kj7dts-server.tail34c6a5.ts.net/cps/whoami';

var FIREBASE_CONFIG = {
    apiKey: "AIzaSyArDL_Cd-xDlmA_92xiaDKXXrSLHPbFUNU",
    authDomain: "holden-portal.firebaseapp.com",
    projectId: "holden-portal",
    storageBucket: "holden-portal.firebasestorage.app",
    messagingSenderId: "659387054117",
    appId: "1:659387054117:web:cf420bfd3a348e5aa6a7cc"
};

// Hide page until auth is confirmed, so nothing flashes before a redirect
document.documentElement.style.visibility = 'hidden';

if (!firebase.apps.length) {
    firebase.initializeApp(FIREBASE_CONFIG);
}

(function () {
    var OK = 'cps.ok';        // which account the server last said yes to on this device ('no' after a refusal or a sign-out)
    var turn = 0, leaving = false;
    function get() { try { return localStorage.getItem(OK); } catch (e) { return null; } }
    function set(v) { try { localStorage.setItem(OK, v); } catch (e) {} }
    function clearNotice() { var n = document.getElementById('cps-wait'); if (n) n.remove(); }
    function show() { clearNotice(); document.documentElement.style.visibility = 'visible'; }
    function hide() { clearNotice(); document.documentElement.style.visibility = 'hidden'; }

    // Sign out here, drop the copy saved for offline use, and only then go to the sign-in page.
    function out(user) {
        if (leaving) return;
        leaving = true;
        hide();
        set('no');
        var jobs = Promise.all([
            window.caches ? caches.delete('radio-book-data').catch(function () {}) : 0,
            user ? firebase.auth().signOut().catch(function () {}) : 0
        ]);
        Promise.race([jobs, new Promise(function (ok) { setTimeout(ok, 3000); })]).then(function () {
            window.location.replace('/portal-login?next=' + encodeURIComponent(window.location.pathname));
        });
    }

    // Covers the hidden page with a message. Never signs anyone out by itself: a refusal can be a passing server fault.
    function notice(text, user) {
        hide();
        var box = document.createElement('div');
        box.id = 'cps-wait';
        box.style.cssText = 'visibility:visible;position:fixed;top:0;right:0;bottom:0;left:0;z-index:9999;padding:32px 24px;font:18px/1.4 system-ui,sans-serif;background:#04101f;color:#fff';
        function add(tag, words, click) {
            var e = document.createElement(tag);
            e.textContent = words;
            if (click) { e.onclick = click; e.style.cssText = 'display:block;min-height:44px;margin:16px 0 0;padding:8px 16px;font:inherit;border:1px solid #fff;border-radius:8px;background:none;color:inherit'; }
            box.appendChild(e);
        }
        add('div', text);
        add('button', 'Try again', function () { window.location.reload(); });
        if (user) add('button', 'Use another account', function () { out(user); });
        document.body.appendChild(box);
    }

    firebase.auth().onAuthStateChanged(function (user) {
        var mine = ++turn;
        if (!user) { out(null); return; }
        var before = get(), known = before === user.uid, answered = false;
        if (known) show(); else hide();

        // Ignore an answer about someone who is no longer the one signed in.
        function current() {
            var u = firebase.auth().currentUser;
            return !leaving && mine === turn && u && u.uid === user.uid;
        }
        function noAnswer() {
            if (known || !current()) return;
            // A copy saved before this check existed can only be from someone who was allowed: don't lock it.
            var old = before === null && window.caches ? caches.match('/cps/codeplug/saved-data', { cacheName: 'radio-book-data' }).catch(function () {}) : Promise.resolve();
            old.then(function (has) {
                if (answered || !current()) return;
                if (has) show(); else notice("Can't check your sign-in right now.");
            });
        }
        setTimeout(function () { if (!answered) noAnswer(); }, 10000);   // a later answer still counts
        user.getIdToken().then(function (t) {
            return fetch(CPS_WHOAMI, { cache: 'no-store', headers: { Authorization: 'Bearer ' + t } });
        }).then(function (r) { return r.status; }, function () { return 0; }).then(function (status) {
            if (!current()) return;
            if (status === 200) { answered = true; set(user.uid); show(); }
            else if (status === 403) {
                answered = true;
                if (known) return;   // could be a passing fault: the page's own data request decides
                set('no');
                notice("This account can't open the codeplug pages right now.", user);
            }
            else noAnswer();
        });
    });
})();
