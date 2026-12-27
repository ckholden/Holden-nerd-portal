/* HoldenRadio in-app Heard: the list and the map (12-26, drawing v3-10; first shipped as hd2.3, 2026-11-03).
   index.html loads this file the first time the Heard tab is opened, so the Talk screen never pays for it.
   Data: this app's own calls (index.html's heardOwn) and one GET of dmrfeed /snapshot every 15 s, only while Heard is on
   screen. Not the SSE stream: that re-sends every feed in full every 3-5 s (~55 MB an hour on a phone's data plan) and holds
   one of dmrfeed's 16 viewer slots for as long as the app is open. A snapshot is ~55 KB and holds nothing.
   Read-only: no Firebase database reads or writes, and nothing here changes a channel or pages anyone. Rows, the sheet and
   the buttons are index.html's (heardList, heardActs, heardGo, heardPage), with that page's own checks.
   Blocks marked "board" are copied unchanged from /svr/dmr/index.html, so the two screens agree on ages and pin placement;
   the build script that copies them is in the session notes. Everything else is written for the phone.
   hd2.4.2 (2026-11-10): feed text is third-party. The board's normalisers (copied below) clean and cap every field (tx), a
   row that can't be read is skipped, and feed text only ever reaches the page as text. */
(function(){
var FEED='https://kj7dts-server.tail34c6a5.ts.net/dmrfeed', POLL_MS=15000, PAGE_ROWS=20;
var feeds={hs:null,net:null,bm:null,tgif:null};
// everything, until he picks one source. Remembered, and always said on screen (renderFilter)
var src='all'; try{ var _s=localStorage.getItem('hd2_hsrc'); if(_s==='own'||_s==='net'||_s==='bm'||_s==='tgif'||_s==='hs'||_s==='link')src=_s; }catch(e){}
// one talkgroup picked from a "last 60 min" chip, or null. Kept in memory only: a filter saved across
// launches is what silently emptied the web board on 2026-08-09, and on a phone nobody would know it was still on.
var tgFilter=null, tgName='', query='', fpOpen=false, lim=PAGE_ROWS;
var view=null;                       // 'list' | 'map' while one is on screen, null otherwise
var pollT=null, gen=0, inFlight=false, lastOk=0, lastErr=null, fails=0, n401=0, denied=false, skewMs=0;
var FETCH_MS=12000;                  // a stuck Funnel connection is given up on, so the screen can say so
// "Keep screen awake" means a phone left on this view never goes to the background: after 10 min with no touch the
// updates pause (a snapshot every 15 s is ~13 MB an hour) until the next tap. A touch or scroll also holds a poll
// redraw for 3 s (holdAt), so a row or chip doesn't move out from under a finger that is about to tap it.
var IDLE_MS=600000, HOLD_MS=3000, lastTouch=Date.now(), holdAt=0, paused=false, waking=false, wakeDraw=false, renderT=null, wakeT=null, lastRenderAt=0;
// a feed (hs/net/bm/tgif) or a redraw that tripped the code: said on screen, not hidden, and only on the networks it affects
var badFeeds={}, renderErr=false;
var COARSE=false; try{ COARSE=matchMedia('(pointer: coarse)').matches; }catch(e){}   // a finger: 44 px tap boxes, pins kept apart
var placeMode='rep';                 // pin at the repeater site first (the board's default); the phone has no toggle
var mapObj=null, mapMk=[], tileLyr=null, userMoved=false, mapOpen=false, leafletState=0, leafletFailAt=0;
var shownRows=[], lastC={all:[],hidden:0};
function $id(i){ return document.getElementById(i); }
function el(tag,cls,txt){ var e=document.createElement(tag); if(cls)e.className=cls; if(txt!=null)e.textContent=txt; return e; }
function btn(cls,txt,act){ var b=el('button',cls,txt); b.type='button'; if(act)b.dataset.act=act; return b; }
function put(e,t){ if(e&&e.textContent!==t)e.textContent=t; }   // written only when it changed, so a poll says nothing to a screen reader
// phone clock minus server clock, measured on every snapshot: row ages are read on the server's clock, so a phone whose
// clock is a minute off still shows the right time for someone who just unkeyed.
function srvNow(){ return Date.now()-skewMs; }

/* ---------- board: cleaning and normalising feed rows ---------- */
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function arr(v){return Array.isArray(v)?v:(v?Object.values(v):[]);}
// Feed text (TGIF/BM/PNW names, RadioID QTHs, repeater names) is third-party. tx() makes one field safe to show and to
// work with: a non-text value is '', control characters become a space, and bidi controls, zero-width characters and lone
// UTF-16 halves are dropped (an unclosed U+202E reversed the text after it, "#3151" read "1513#"; a lone half made
// encodeURIComponent throw, which blanked the whole table). Longer than n, it is cut with an ellipsis (2026-11-10).
var _TXBAD=/[\u0000-\u001f\u007f-\u009f\u2028\u2029]|[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\ud800-\udfff]/gu;
function tx(v,n){if(!v||typeof v==='object'||typeof v==='function')return '';var s=String(v).replace(_TXBAD,function(c){return (c<'\u00a0'||c==='\u2028'||c==='\u2029')?' ':'';});if(n&&s.length>n){s=s.slice(0,n);if(/[\ud800-\udbff]$/.test(s))s=s.slice(0,-1);s+='\u2026';}return s;}
function txDig(v){var s=tx(v);return /^\d{1,10}$/.test(s)?s:'';}   // a number field (tgid): digits, or nothing
function txCnt(v){var n=(typeof v==='number'||typeof v==='string')?Math.floor(+v):NaN;return (isFinite(n)&&n>=1)?Math.min(n,99999):1;}
// Feed text as HTML: escaped, isolated (<bdi>: right-to-left text can't move the "#3151" next to it) and, only when it
// has a run of 24+ characters with no space, allowed to break anywhere so it can't widen the table. Normal text is unchanged.
function fx(s){s=String(s==null?'':s);return s?'<bdi'+(/\S{24}/.test(s)?' class="brk"':'')+'>'+esc(s)+'</bdi>':'';}
// a row the code can't read is skipped, not the whole feed
function _rows(a,f){var o=[];arr(a).forEach(function(r){if(!r||typeof r!=='object')return;try{o.push(f(r));}catch(e){}});return o;}
function encU(s){try{return encodeURIComponent(s);}catch(e){return '';}}   // never throws: one row's text must not stop the drawing
// Every text field goes through tx() (cleaned, capped), tgid is digits or '', cnt a whole number >= 1, and a row that
// can't be read is skipped (_rows), so one bad row from any feed can't blank or break the board (2026-11-10).
function normHS(d){d=d||{};return _rows(d.lh,function(r){return {t:tx(r.t,20),call:tx(r.call,32).toUpperCase(),name:tx(r.name,64),loc:tx(r.loc,96),tg:tx(r.tgname||r.tg,64),tgid:txDig(r.tgid),rep:'',src:'hs',dmrid:tx(r.dmrid,16),cnt:1,now:!!r.now};});}
function normNET(d){d=d||{};return _rows(d.rows,function(r){return {t:tx(r.t,20),call:tx(r.call,32).toUpperCase(),name:tx(r.name,64),loc:tx(r.qth,96),tg:tx(r.tg,64),tgid:'',rep:tx(r.rep,128),site:tx(r.site,48),src:'net',dmrid:tx(r.dmrid,16),cnt:txCnt(r.cnt),now:!!r.now};});}
function normBM(d){d=d||{};return _rows(d.rows,function(r){return {t:tx(r.t,20),startEpoch:_epochOrNull(r.startEpoch),call:tx(r.call,32).toUpperCase(),name:tx(r.name,64),loc:tx(r.qth,96),tg:tx(r.tg,64),tgid:txDig(r.tgid),rep:tx(r.rep,128),site:tx(r.site,48),src:'bm',dmrid:tx(r.dmrid,16),cnt:txCnt(r.cnt),now:!!r.now};});}   // startEpoch = the session start as a real unix time (seconds); rowAgeSec() prefers it over the `t` clock string
function normTGIF(d){d=d||{};return _rows(d.rows,function(r){return {t:tx(r.t,20),startEpoch:_epochOrNull(r.startEpoch),call:tx(r.call,32).toUpperCase(),name:tx(r.name,64),loc:tx(r.qth,96),tg:tx(r.tg,64),tgid:txDig(r.tgid),rep:tx(r.rep,128),site:tx(r.site,48),src:'tgif',dmrid:tx(r.dmrid,16),cnt:txCnt(r.cnt),now:!!r.now};});}   // TGIF (dmrfeed only, no Firebase copy): the bm row shape, site "TGIF", or "TGIF-BRIDGE" for HOLDEN1 heard by our own bridge. A row that isn't an object is skipped, so the newest feed can't blank the other three
/* ---------- board: feed freshness (arrival vs content change vs bm true age) ---------- */
// The web board keeps its own copy under dmrFeedSeen; this app keeps a separate one (same origin, different page).
var SEEN_KEY='hd2_lhseen', _feedSeen={};
try{ var _fsRaw=JSON.parse(localStorage.getItem(SEEN_KEY)||'{}');
  Object.keys(_fsRaw).forEach(function(k){ _feedSeen[k]={at:0,sig:_fsRaw[k].sig,changedAt:_fsRaw[k].changedAt}; }); }catch(e){ _feedSeen={}; }
function _contentAgeSec(name, val){
  if(name !== 'bm' && name !== 'tgif') return null;
  var rows = (val && val.rows) || [], ts = val && val.ts;
  if(!rows.length || !ts) return null;
  // Use startEpoch -- a REAL unix timestamp present on every bm row (measured 2026-08-10).
  // This removes clock-string parsing entirely, which kills three bug classes at once:
  // timezone ambiguity, midnight wrap, and the start-vs-stop ordering trap below.
  //
  // ⚠ Why rows[0] must never be trusted here: bm rows ARE newest-first, but ordered by
  // when the row last CHANGED (Session-Stop), while `t` displays the session START. A
  // transmission that began 20 min ago and just ended sits at the top showing a 20-minute
  // -old start time. That is what told Christian "BrandMeister has stalled" on a feed
  // that was 28 s fresh. pnw never shows it because its keyups are short (start ~= end).
  var live = false, newest = null, i, se;
  for(i = 0; i < rows.length; i++){
    if(rows[i] && rows[i].now) live = true;              // authoritative Session-Start, still keyed
    se = rows[i] && rows[i].startEpoch;
    if(typeof se === 'number' && isFinite(se) && (newest === null || se > newest)) newest = se;
  }
  if(live) return 0;                                     // someone is on air right now
  if(newest !== null) return Math.max(0, ts - newest);

  // Fallback only if a future collector drops startEpoch: scan every row's clock string
  // and take the smallest age. Still order-independent. The row clocks are Pacific, so the
  // publish time is read on the Pacific clock too (pacSecOfDay, next to rowAgeSec()).
  var pubSec = pacSecOfDay(ts * 1000);
  var best = null;
  for(i = 0; i < rows.length; i++){
    var t0 = rows[i] && rows[i].t, m = (typeof t0 === 'string' ? t0 : '').match(/^(\d{1,2}):(\d{2}):(\d{2})/);
    if(!m) continue;
    var age = pubSec - ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]));
    if(age < -120) age += 86400;    // row heard before Pacific midnight, published after it
    if(age < 0) age = 0;
    if(best === null || age < best) best = age;
  }
  return best;
}

var STALL_MS = 15 * 60 * 1000;      // nothing arrived at all -> transport problem
var QUIET_MS = 30 * 60 * 1000;      // arriving but unchanged -> plausibly just a quiet band
var FROZEN_MS = 3 * 60 * 60 * 1000; // unchanged for hours -> almost certainly stalled upstream

function _feedSig(val){
  try{
    var rows = (val && (val.rows || val.lh)) || [];
    if(!rows.length) return 'empty';
    // ⚠ Order-INDEPENDENT on purpose. Keying on rows[0] meant that when a stable old row
    // sat at index 0 (which `bm` does -- its rows are not sorted newest-first), the
    // signature never changed even as new traffic arrived behind it. changedAt then froze
    // at first sighting and the banner escalated on a perfectly healthy feed. Hash every
    // row's identity, sorted, so ANY new or departed row moves the signature.
    var parts = [];
    for(var i = 0; i < rows.length; i++) parts.push((rows[i].t || '') + '~' + (rows[i].call || ''));
    parts.sort();
    var s = parts.join(','), h = 0;
    for(var j = 0; j < s.length; j++) h = (h * 31 + s.charCodeAt(j)) | 0;
    return rows.length + '|' + h;
  }catch(e){ return 'err'; }
}

function _relMin(ms){
  var m = Math.floor(ms / 60000);
  if(m < 60) return m + ' min';
  var h = Math.floor(m / 60);
  return h + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
}
/* ---------- board: map tables (state, city, PNW tower and country centroids) and placement ---------- */
var STCEN={AL:[32.8,-86.8],AK:[63.5,-152.0],AZ:[34.2,-111.7],AR:[34.9,-92.4],CA:[37.2,-119.3],CO:[39.0,-105.5],CT:[41.6,-72.7],DE:[39.0,-75.5],DC:[38.9,-77.0],FL:[28.6,-82.4],GA:[32.6,-83.4],HI:[20.5,-156.4],ID:[44.4,-114.6],IL:[40.0,-89.2],IN:[39.9,-86.3],IA:[42.0,-93.5],KS:[38.5,-98.4],KY:[37.5,-85.3],LA:[31.0,-92.0],ME:[45.4,-69.2],MD:[39.0,-76.8],MA:[42.3,-71.8],MI:[44.3,-85.4],MN:[46.3,-94.3],MS:[32.7,-89.7],MO:[38.4,-92.5],MT:[46.9,-110.0],NE:[41.5,-99.8],NV:[39.3,-116.6],NH:[43.7,-71.6],NJ:[40.2,-74.7],NM:[34.4,-106.1],NY:[42.9,-75.5],NC:[35.6,-79.4],ND:[47.5,-100.5],OH:[40.3,-82.8],OK:[35.6,-97.5],OR:[44.0,-120.5],PA:[40.9,-77.8],RI:[41.7,-71.5],SC:[33.9,-80.9],SD:[44.4,-100.2],TN:[35.9,-86.4],TX:[31.5,-99.3],UT:[39.3,-111.7],VT:[44.1,-72.7],VA:[37.5,-78.9],WA:[47.4,-120.4],WV:[38.6,-80.6],WI:[44.6,-90.0],WY:[43.0,-107.6],BC:[53.7,-125.0],AB:[54.0,-114.5],SK:[54.0,-106.0],MB:[55.0,-97.0],ON:[50.0,-85.0],QC:[52.0,-72.0],NB:[46.5,-66.0],NS:[45.0,-63.0],PE:[46.4,-63.2],NL:[53.1,-59.0],YT:[63.5,-135.0],NT:[64.0,-119.0],NU:[70.0,-90.0]};
var ESRI='https://server.arcgisonline.com/ArcGIS/rest/services/';
var BASE_ATTR='Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>';
var BASEMAPS=[
  {k:'voyager',lbl:'🗺️',url:ESRI+'World_Street_Map/MapServer/tile/{z}/{y}/{x}',nz:18},
  {k:'positron',lbl:'◻️',url:ESRI+'Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',ref:ESRI+'Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',nz:16},
  {k:'dark',lbl:'🌙',url:ESRI+'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',ref:ESRI+'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',nz:16}
];
var CITYLL={
"PORTLAND OR":[45.5152,-122.6784],"GRESHAM OR":[45.5001,-122.4302],"TROUTDALE OR":[45.5393,-122.3873],"CORBETT OR":[45.5318,-122.2912],"SANDY OR":[45.3973,-122.2615],"ESTACADA OR":[45.2887,-122.3340],"BEAVERTON OR":[45.4871,-122.8037],"HILLSBORO OR":[45.5229,-122.9898],"TIGARD OR":[45.4312,-122.7715],"TUALATIN OR":[45.3843,-122.7637],"LAKE OSWEGO OR":[45.4207,-122.6706],"MILWAUKIE OR":[45.4462,-122.6398],"HAPPY VALLEY OR":[45.4468,-122.5645],"CLACKAMAS OR":[45.4090,-122.5701],"OREGON CITY OR":[45.3573,-122.6068],"WILSONVILLE OR":[45.3018,-122.7737],"CANBY OR":[45.2629,-122.6928],"BEAVERCREEK OR":[45.2984,-122.5470],"COLTON OR":[45.1462,-122.4370],"MULINO OR":[45.2170,-122.5820],"BORING OR":[45.4315,-122.3745],"DAMASCUS OR":[45.4165,-122.4520],"EAGLE CREEK OR":[45.3529,-122.3373],"GLADSTONE OR":[45.3801,-122.5943],"AURORA OR":[45.2307,-122.7540],"OTIS OR":[45.0293,-123.9540],"FOREST GROVE OR":[45.5198,-123.1107],"NEWBERG OR":[45.3001,-122.9734],"MCMINNVILLE OR":[45.2101,-123.1987],"WOODBURN OR":[45.1437,-122.8551],"MOLALLA OR":[45.1465,-122.5773],"SILVERTON OR":[45.0051,-122.7834],"MOUNT ANGEL OR":[45.0673,-122.7959],"STAYTON OR":[44.8007,-122.7962],
"SALEM OR":[44.9429,-123.0351],"KEIZER OR":[44.9901,-123.0262],"DALLAS OR":[44.9193,-123.3170],"ALBANY OR":[44.6365,-123.1059],"CORVALLIS OR":[44.5646,-123.2620],"LEBANON OR":[44.5365,-122.9070],"SWEET HOME OR":[44.3976,-122.7362],"EUGENE OR":[44.0521,-123.0868],"SPRINGFIELD OR":[44.0462,-123.0220],"MEDFORD OR":[42.3265,-122.8756],"ASHLAND OR":[42.1946,-122.7095],"GRANTS PASS OR":[42.4390,-123.3284],"ROSEBURG OR":[43.2165,-123.3417],"KLAMATH FALLS OR":[42.2249,-121.7817],"LAKEVIEW OR":[42.1888,-120.3453],
"BEND OR":[44.0582,-121.3153],"REDMOND OR":[44.2726,-121.1739],"PRINEVILLE OR":[44.2999,-120.8345],"POWELL BUTTE OR":[44.2476,-121.0175],"MADRAS OR":[44.6335,-121.1295],"SISTERS OR":[44.2909,-121.5492],"LA PINE OR":[43.6704,-121.5042],"TERREBONNE OR":[44.3529,-121.1778],"CULVER OR":[44.5257,-121.2131],"METOLIUS OR":[44.5846,-121.1781],
"HOOD RIVER OR":[45.7054,-121.5215],"THE DALLES OR":[45.5946,-121.1787],"CASCADE LOCKS OR":[45.6690,-121.8912],"GOVERNMENT CAMP OR":[45.3037,-121.7561],"MT HOOD OR":[45.3037,-121.7561],"BIGGS JUNCTION OR":[45.6698,-120.8328],"PINE HOLLOW OR":[45.2484,-121.2947],
"BOARDMAN OR":[45.8393,-119.7006],"HERMISTON OR":[45.8404,-119.2895],"PENDLETON OR":[45.6721,-118.7886],"LA GRANDE OR":[45.3246,-118.0877],"BAKER CITY OR":[44.7749,-117.8344],"ONTARIO OR":[44.0266,-116.9629],"JOHN DAY OR":[44.4165,-118.9530],"BURNS OR":[43.5865,-119.0541],
"NEWPORT OR":[44.6368,-124.0535],"ASTORIA OR":[46.1879,-123.8313],"SEASIDE OR":[45.9932,-123.9226],"CANNON BEACH OR":[45.8918,-123.9615],"MANZANITA OR":[45.7176,-123.9351],"TILLAMOOK OR":[45.4562,-123.8426],"LINCOLN CITY OR":[44.9582,-124.0179],"FLORENCE OR":[43.9826,-124.0998],"WALDPORT OR":[44.4265,-124.0687],"REEDSPORT OR":[43.7023,-124.0967],"COOS BAY OR":[43.3665,-124.2179],"BANDON OR":[43.1190,-124.4085],"GOLD BEACH OR":[42.4073,-124.4212],"BROOKINGS OR":[42.0526,-124.2840],
"RAINIER OR":[46.0899,-122.9426],"ST HELENS OR":[45.8646,-122.8115],"SCAPPOOSE OR":[45.7548,-122.8779],"COLUMBIA CITY OR":[45.8912,-122.8087],"CLATSKANIE OR":[46.1015,-123.2065],"VERNONIA OR":[45.8590,-123.1926],
"SEATTLE WA":[47.6062,-122.3321],"BELLEVUE WA":[47.6101,-122.2015],"REDMOND WA":[47.6740,-122.1215],"KIRKLAND WA":[47.6769,-122.2060],"RENTON WA":[47.4829,-122.2171],"KENT WA":[47.3809,-122.2348],"AUBURN WA":[47.3073,-122.2285],"FEDERAL WAY WA":[47.3223,-122.3126],"SHORELINE WA":[47.7557,-122.3415],"LYNNWOOD WA":[47.8279,-122.3054],"EVERETT WA":[47.9790,-122.2021],"MARYSVILLE WA":[48.0518,-122.1771],"TULALIP WA":[48.0623,-122.2884],"TACOMA WA":[47.2529,-122.4443],"PUYALLUP WA":[47.1854,-122.2929],"LAKEWOOD WA":[47.1718,-122.5185],"BREMERTON WA":[47.5673,-122.6329],
"OLYMPIA WA":[47.0379,-122.9007],"LACEY WA":[47.0343,-122.8232],"TUMWATER WA":[47.0073,-122.9093],"CENTRALIA WA":[46.7162,-122.9543],"CHEHALIS WA":[46.6621,-122.9640],"SHELTON WA":[47.2151,-123.1007],"OCEAN SHORES WA":[46.9737,-124.1563],"ABERDEEN WA":[46.9754,-123.8157],"HOQUIAM WA":[46.9809,-123.8893],"COSMOPOLIS WA":[46.9573,-123.7749],"CATHLAMET WA":[46.2054,-123.3826],"LONGVIEW WA":[46.1382,-122.9382],"KELSO WA":[46.1468,-122.9084],"ARIEL WA":[45.9568,-122.5709],"VANCOUVER WA":[45.6387,-122.6615],"CAMAS WA":[45.5871,-122.3945],"WASHOUGAL WA":[45.5826,-122.3534],"BATTLE GROUND WA":[45.7807,-122.5337],"BRUSH PRAIRIE WA":[45.7343,-122.5343],"TROUT LAKE WA":[46.0007,-121.5289],
"BELLINGHAM WA":[48.7519,-122.4787],"MOUNT VERNON WA":[48.4201,-122.3346],"ANACORTES WA":[48.5126,-122.6127],"OAK HARBOR WA":[48.2932,-122.6432],"PORT ANGELES WA":[48.1181,-123.4307],"PORT TOWNSEND WA":[48.1170,-122.7604],"SEQUIM WA":[48.0795,-123.1021],"SULTAN WA":[47.8615,-121.8154],
"LEAVENWORTH WA":[47.5962,-120.6615],"CLE ELUM WA":[47.1954,-120.9395],"ELLENSBURG WA":[46.9965,-120.5478],"NANEUM RIDGE WA":[47.2532,-120.3817],"RAVENS ROOST WA":[47.0242,-121.3347],"WENATCHEE WA":[47.4235,-120.3103],"CHELAN WA":[47.8410,-120.0165],"OMAK WA":[48.4110,-119.5276],"WINTHROP WA":[48.4763,-120.1836],"MOSES LAKE WA":[47.1301,-119.2781],"EPHRATA WA":[47.3179,-119.5533],
"YAKIMA WA":[46.6021,-120.5059],"SUNNYSIDE WA":[46.3237,-120.0087],"GRANDVIEW WA":[46.2543,-119.9017],"PROSSER WA":[46.2068,-119.7686],"TRI-CITIES WA":[46.2400,-119.2000],"KENNEWICK WA":[46.2112,-119.1372],"PASCO WA":[46.2396,-119.1006],"RICHLAND WA":[46.2857,-119.2845],"WALLA WALLA WA":[46.0646,-118.3430],
"SPOKANE WA":[47.6588,-117.4260],"SPOKANE VALLEY WA":[47.6733,-117.2394],"PULLMAN WA":[46.7313,-117.1796],"PALOUSE WA":[46.9098,-117.0788],"COLFAX WA":[46.8804,-117.3644],
"COEUR D'ALENE ID":[47.6777,-116.7805],"POST FALLS ID":[47.7180,-116.9516],"SAINT MARIES ID":[47.3088,-116.5690],"LEWISTON ID":[46.4165,-117.0177],"MOSCOW ID":[46.7324,-117.0002],"BOISE ID":[43.6150,-116.2023],"MERIDIAN ID":[43.6121,-116.3915],"NAMPA ID":[43.5407,-116.5635],"CALDWELL ID":[43.6629,-116.6874],"TWIN FALLS ID":[42.5558,-114.4701],"IDAHO FALLS ID":[43.4917,-112.0339],"POCATELLO ID":[42.8713,-112.4455],
"VANCOUVER BC":[49.2827,-123.1207],"NORTH VANCOUVER BC":[49.3200,-123.0724],"NEW WESTMINSTER BC":[49.2057,-122.9110],"MAPLE RIDGE BC":[49.2194,-122.5984],"SQUAMISH BC":[49.7017,-123.1558],"WHISTLER BC":[50.1163,-122.9574],"VICTORIA BC":[48.4284,-123.3656],"NANAIMO BC":[49.1659,-123.9401],"LADYSMITH BC":[48.9975,-123.8189],"KELOWNA BC":[49.8880,-119.4960],"KAMLOOPS BC":[50.6745,-120.3273],
"MISSOULA MT":[46.8721,-113.9940],"KALISPELL MT":[48.1958,-114.3129],"HELENA MT":[46.5891,-112.0391],"BOZEMAN MT":[45.6770,-111.0429],"BUTTE MT":[46.0038,-112.5348],"GREAT FALLS MT":[47.5052,-111.3008],"BILLINGS MT":[45.7833,-108.5007],"HAMILTON MT":[46.2470,-114.1601],
"SALT LAKE CITY UT":[40.7608,-111.8910],"WEST VALLEY CITY UT":[40.6916,-112.0011],"PROVO UT":[40.2338,-111.6585],"OREM UT":[40.2969,-111.6946],"OGDEN UT":[41.2230,-111.9738],"LAYTON UT":[41.0602,-111.9711],"SANDY UT":[40.5649,-111.8389],"LOGAN UT":[41.7370,-111.8338],"ST GEORGE UT":[37.0965,-113.5684],
"SACRAMENTO CA":[38.5816,-121.4944],"REDDING CA":[40.5865,-122.3917],"RED BLUFF CA":[40.1785,-122.2358],"CHICO CA":[39.7285,-121.8375],"EUREKA CA":[40.8021,-124.1637],"CRESCENT CITY CA":[41.7558,-124.2026],"YREKA CA":[41.7354,-122.6345],"MOUNT SHASTA CA":[41.3099,-122.3106],"SUSANVILLE CA":[40.4163,-120.6530],"WRIGHTWOOD CA":[34.3608,-117.6337],
"LOS ANGELES CA":[34.0522,-118.2437],"SAN FRANCISCO CA":[37.7749,-122.4194],"SAN JOSE CA":[37.3382,-121.8863],"SAN DIEGO CA":[32.7157,-117.1611],"FRESNO CA":[36.7378,-119.7871],"BAKERSFIELD CA":[35.3733,-119.0187],"LAS VEGAS NV":[36.1699,-115.1398],"RENO NV":[39.5296,-119.8138],"PHOENIX AZ":[33.4484,-112.0740],"MESA AZ":[33.4152,-111.8315],"TUCSON AZ":[32.2226,-110.9747],"DENVER CO":[39.7392,-104.9903],"COLORADO SPRINGS CO":[38.8339,-104.8214],"ALBUQUERQUE NM":[35.0844,-106.6504],"GRANTS NM":[35.1476,-107.8526],"EL PASO TX":[31.7619,-106.4850],"SAN ANTONIO TX":[29.4241,-98.4936],"AUSTIN TX":[30.2672,-97.7431],"HOUSTON TX":[29.7604,-95.3698],"DALLAS TX":[32.7767,-96.7970],"FORT WORTH TX":[32.7555,-97.3308],"OKLAHOMA CITY OK":[35.4676,-97.5164],"TULSA OK":[36.1540,-95.9928],"WICHITA KS":[37.6872,-97.3301],"KANSAS CITY MO":[39.0997,-94.5786],"ST LOUIS MO":[38.6270,-90.1994],"OMAHA NE":[41.2565,-95.9345],"MINNEAPOLIS MN":[44.9778,-93.2650],"CHICAGO IL":[41.8781,-87.6298],"MILWAUKEE WI":[43.0389,-87.9065],"INDIANAPOLIS IN":[39.7684,-86.1581],"FORT WAYNE IN":[41.0793,-85.1394],"COLUMBUS OH":[39.9612,-82.9988],"CLEVELAND OH":[41.4993,-81.6944],"CINCINNATI OH":[39.1031,-84.5120],"DETROIT MI":[42.3314,-83.0458],"LOUISVILLE KY":[38.2527,-85.7585],"NASHVILLE TN":[36.1627,-86.7816],"MEMPHIS TN":[35.1495,-90.0490],"ATLANTA GA":[33.7490,-84.3880],"CHARLOTTE NC":[35.2271,-80.8431],"RALEIGH NC":[35.7796,-78.6382],"JACKSONVILLE FL":[30.3322,-81.6557],"ORLANDO FL":[28.5383,-81.3792],"TAMPA FL":[27.9506,-82.4572],"MIAMI FL":[25.7617,-80.1918],"NEW ORLEANS LA":[29.9511,-90.0715],"WASHINGTON DC":[38.9072,-77.0369],"BALTIMORE MD":[39.2904,-76.6122],"PHILADELPHIA PA":[39.9526,-75.1652],"PITTSBURGH PA":[40.4406,-79.9959],"NEW YORK NY":[40.7128,-74.0060],"BUFFALO NY":[42.8864,-78.8784],"BOSTON MA":[42.3601,-71.0589],"RICHMOND VA":[37.5407,-77.4360],
"TORONTO ON":[43.6532,-79.3832],"OTTAWA ON":[45.4215,-75.6972],"HAMILTON ON":[43.2557,-79.8711],"MONTREAL QC":[45.5017,-73.5673],"QUEBEC CITY QC":[46.8139,-71.2080],"CALGARY AB":[51.0447,-114.0719],"EDMONTON AB":[53.5461,-113.4938],"WINNIPEG MB":[49.8951,-97.1384]
};
// PNWDigital repeater SITES with exact tower coords (from pnwdigital.net site pins, web-verified) — for snapping RF ops to the exact repeater.
var PNWREP=[
{c:"VE7XWX",city:"Whistler",st:"BC",site:"Blackcomb Mtn",ll:[50.07853,-122.89569]},{c:"VA7DXH",city:"Ladysmith",st:"BC",site:"Nanaimo",ll:[49.16608,-123.93867]},{c:"VE7NWR",city:"New Westminster",st:"BC",site:"",ll:[49.2057,-122.911]},{c:"VE7RAG",city:"North Vancouver",st:"BC",site:"Mt Seymour",ll:[49.3932,-122.9447]},{c:"VE7XWX",city:"Squamish",st:"BC",site:"",ll:[49.75711,-123.14828]},{c:"VE7RYS",city:"Vancouver",st:"BC",site:"UBC",ll:[49.2606,-123.246]},{c:"VE7BEL",city:"Victoria",st:"BC",site:"",ll:[48.4284,-123.3656]},{c:"VE7VIC",city:"Victoria",st:"BC",site:"",ll:[48.4284,-123.3656]},
{c:"N6GGS",city:"Blue Ridge",st:"CA",site:"Blue Ridge",ll:[34.3481,-117.6712]},{c:"KA6P",city:"Santiago Pk",st:"CA",site:"Santiago Pk",ll:[33.7103,-117.5342]},{c:"KA6P",city:"Wrightwood",st:"CA",site:"Wrightwood",ll:[34.35525,-117.63289]},
{c:"WA7DMR",city:"Coeur d'Alene",st:"ID",site:"Blossom Ridge",ll:[47.6591,-116.9638]},{c:"WA7DMR",city:"Coeur d'Alene",st:"ID",site:"Coeur d'Alene Metro",ll:[47.68036,-116.77606]},{c:"KB7SIJ",city:"Lewiston",st:"ID",site:"Craig Mtn",ll:[46.076,-116.8515]},{c:"KB7SIJ",city:"Saint Joe",st:"ID",site:"Saint Joe Baldy",ll:[47.22,-116.25]},
{c:"W7GXJ",city:"Bend",st:"OR",site:"Powell Butte",ll:[44.2476,-121.0175]},{c:"N7LF",city:"Biggs Junction",st:"OR",site:"Juniper Point",ll:[45.66408,-120.83756]},{c:"N7LF",city:"Boardman",st:"OR",site:"Golgotha Butte",ll:[45.83333,-119.77228]},{c:"N7LF",city:"Cascade Locks",st:"OR",site:"Cascade Locks",ll:[45.6773,-121.8934]},{c:"N7LF",city:"Corbett",st:"OR",site:"Lookout Point",ll:[45.55075,-122.29939]},{c:"N7MAQ",city:"Dallas",st:"OR",site:"City View",ll:[44.92647,-123.32014]},{c:"N7LF",city:"Gresham",st:"OR",site:"Hospital",ll:[45.50022,-122.46792]},{c:"K7RPT",city:"Hillsboro",st:"OR",site:"Saddle Mtn",ll:[45.5482,-123.3748]},{c:"N7LF",city:"Hood River",st:"OR",site:"Burdoin Mtn",ll:[45.74961,-121.52369]},{c:"N7LF",city:"Hood River",st:"OR",site:"Mt Defiance",ll:[45.65406,-121.71406]},{c:"N5GB",city:"Manzanita",st:"OR",site:"Manzanita",ll:[45.72128,-123.93031]},{c:"K7PN",city:"Mt Hood",st:"OR",site:"Government Camp",ll:[45.3035,-121.7508]},{c:"N7LF",city:"Pine Hollow",st:"OR",site:"Pine Hollow",ll:[45.2352,-121.2837]},{c:"KA7AGH",city:"Portland",st:"OR",site:"Mt Scott",ll:[45.48128,-122.58789]},{c:"WA7HAA",city:"Portland",st:"OR",site:"PPMC",ll:[45.5268,-122.6114]},{c:"K7RPT",city:"Portland",st:"OR",site:"Westhills",ll:[45.5106,-122.7649]},{c:"K7RPT",city:"Prineville",st:"OR",site:"Grizzly Mtn",ll:[44.43694,-120.95481]},{c:"N7CCO",city:"Prineville",st:"OR",site:"Town Center",ll:[44.2999,-120.8344]},{c:"K7LWV",city:"Salem",st:"OR",site:"Popcorn Hill",ll:[44.9525,-123.07339]},{c:"W7SRA",city:"Salem",st:"OR",site:"Prospect Hill",ll:[44.8546,-123.122]},{c:"N7LF",city:"The Dalles",st:"OR",site:"Stacker Butte",ll:[45.599,-121.16067]},{c:"N3EG",city:"Rainier",st:"OR",site:"Rainier Hill",ll:[46.14581,-122.91689]},
{c:"WA7DMR",city:"Ariel",st:"WA",site:"Ariel",ll:[45.96839,-122.59094]},{c:"N7ERP",city:"Bellevue",st:"WA",site:"Cougar Mtn",ll:[47.5404,-122.0993]},{c:"WA7DMR",city:"Bellevue",st:"WA",site:"Cougar Mtn",ll:[47.5404,-122.0993]},{c:"AF7PR",city:"Bellingham",st:"WA",site:"Lookout Mtn",ll:[48.7191,-122.3554]},{c:"K7SKW",city:"Bellingham",st:"WA",site:"Lookout Mtn",ll:[48.7191,-122.3554]},{c:"WA7HAA",city:"Brush Prairie",st:"WA",site:"Clark Range",ll:[45.72797,-122.41544]},{c:"W6UDF",city:"Cathlamet",st:"WA",site:"Wahkiakum HS",ll:[46.19653,-123.37542]},{c:"AF7PR",city:"Chehalis",st:"WA",site:"BawFaw Mtn",ll:[46.48797,-123.21506]},{c:"W7ZA",city:"Cosmopolis",st:"WA",site:"Cosmopolis",ll:[46.95069,-123.78286]},{c:"K7SKW",city:"Ellensburg",st:"WA",site:"SunEast",ll:[47.00936,-120.53747]},{c:"WA7DMR",city:"Ephrata",st:"WA",site:"Beasley Hill",ll:[47.34153,-119.58222]},{c:"WA7DMR",city:"Naneum Ridge",st:"WA",site:"Naneum Ridge",ll:[47.27417,-120.40675]},{c:"WA7DMR",city:"Ocean Shores",st:"WA",site:"Town Center",ll:[46.9735,-124.1563]},{c:"K7LL",city:"Palouse",st:"WA",site:"Kamiak Butte",ll:[46.86247,-117.16761]},{c:"WA7DMR",city:"Prosser",st:"WA",site:"Horse Haven",ll:[46.26596,-119.77176]},{c:"K7LL",city:"Pullman",st:"WA",site:"WSU",ll:[46.75375,-117.16286]},{c:"WA7DMR",city:"Ravens Roost",st:"WA",site:"Ravens Roost",ll:[47.0242,-121.3347]},{c:"W7WWI",city:"Seattle",st:"WA",site:"Capitol Hill",ll:[47.60833,-122.32222]},{c:"K7NWS",city:"Seattle",st:"WA",site:"Museum of Flight",ll:[47.52278,-122.30361]},{c:"K7NWS",city:"Seattle",st:"WA",site:"West Tiger Mtn 2",ll:[47.50875,-121.98506]},{c:"N9VW",city:"Shelton",st:"WA",site:"Spencer Lk",ll:[47.236,-123.031]},{c:"K7LFP",city:"Shoreline",st:"WA",site:"Shoreline",ll:[47.7557,-122.3415]},{c:"KC7AAD",city:"Spokane",st:"WA",site:"Lookout Point",ll:[47.77989,-117.50939]},{c:"K7TJ",city:"Spokane",st:"WA",site:"Krell Hill",ll:[47.57844,-117.40333]},{c:"WA7DMR",city:"Spokane",st:"WA",site:"Krell Hill",ll:[47.57844,-117.40333]},{c:"WA7DMR",city:"Spokane Valley",st:"WA",site:"Ridgecrest",ll:[47.82594,-117.23539]},{c:"KE7SFF",city:"Sultan",st:"WA",site:"Haystack Mtn",ll:[47.81069,-121.75136]},{c:"KG7KPH",city:"Tacoma",st:"WA",site:"Ruston",ll:[47.3043,-122.5115]},{c:"N7ER",city:"Tacoma",st:"WA",site:"Baldi Mtn",ll:[47.2212,-121.851]},{c:"WA7DMR",city:"Tacoma",st:"WA",site:"Baldi Mtn",ll:[47.2212,-121.851]},{c:"WA7DMR",city:"Tri-Cities",st:"WA",site:"Jump Off Joe",ll:[46.24247,-119.21711]},{c:"N7LF",city:"Trout Lake",st:"WA",site:"Flattop Mtn",ll:[46.02764,-121.61219]},{c:"KJ7ICL",city:"Tulalip",st:"WA",site:"Tulalip East",ll:[48.06953,-122.29311]},{c:"N7RHT",city:"Wenatchee",st:"WA",site:"Lower Badger",ll:[47.41436,-120.32314]},{c:"WA7MV",city:"Winthrop",st:"WA",site:"Rendezvous",ll:[48.50758,-120.22881]},{c:"WA7SAR",city:"Yakima",st:"WA",site:"Elephant Mtn",ll:[46.65408,-120.28203]}
];
var PNWLL={};PNWREP.forEach(function(r){var ci=(r.city||'').toUpperCase();if(r.site)PNWLL[r.site.toUpperCase()+'|'+ci]=r.ll;PNWLL[(r.c||'').toUpperCase()+'|'+ci]=r.ll;});
function _pk(s){return (s||'').toUpperCase().replace(/,/g,' ').replace(/\s+/g,' ').trim();}
// A "MM - Name" peer (or one with no 2-letter state) is an MMDVM hotspot, not a fixed repeater.
function isHotspotRep(rep){var s0=((rep||'').split(/\s+[-–—]\s+/)[0]||'').trim();var m=s0.toUpperCase().match(/\b([A-Z]{2})$/);return /^MM\b/i.test(s0)||!(m&&STCEN[m[1]]);}
function hsName(rep){return (rep||'').replace(/^MM\s*[-–—]\s*/i,'').replace(/\s+[a-z]$/i,'').trim();}
// Where they keyed IN (the repeater site). Wide-coverage repeaters mean this isn't exactly where the op is.
function repLL(r){
  if(r.rep&&!/bm.*sourc/i.test(r.rep)&&!isHotspotRep(r.rep)){
    var segs=r.rep.split(/\s+[-–—]\s+/);
    var city=(segs[0]||'').replace(/\s+[A-Z]{2}$/,'').trim().toUpperCase();
    var site=(segs.length>=3?segs[1]:'').trim().toUpperCase();
    var call=((segs[segs.length-1]||'').trim().split(/\s+/)[0]||'').toUpperCase();
    var ll=(site&&PNWLL[site+'|'+city])||PNWLL[call+'|'+city];   // exact tower via site|city or call|city
    if(ll)return {ll:ll,place:(segs[0]||'').trim(),exact:true,via:'rep'};
    var c=CITYLL[_pk(segs[0]||'')];                              // else the repeater's town center
    if(c)return {ll:c,place:(segs[0]||'').trim(),exact:true,via:'rep'};
  }
  return null;
}
// Their radioid.net registered QTH (from the CallWatch operator alias) — where they live, not necessarily where they are now.
function homeLL(r){if(r.loc){var c=CITYLL[_pk(r.loc)];if(c)return {ll:c,place:r.loc.trim(),exact:true,via:'home'};}return null;}
// aprs-dmr.py's resolve() appends the COUNTRY after the state/province code ("Airdrie, AB, Canada"), which
// broke the plain end-of-string match below for every non-US country (found live: every Canadian province
// code went unmatched because the string ends in "Canada", not "AB") -- strip a known trailing country name
// first, then look for the 2-letter code.
function stateLL(r){var loc=(r.loc||'').replace(/,\s*(Canada|United States|USA)\s*$/i,'');var mm=loc.toUpperCase().match(/\b([A-Z]{2})$/);if(mm&&STCEN[mm[1]])return {ll:STCEN[mm[1]],place:mm[1],exact:false,via:'state'};return null;}
// Worldwide fallback (anything stateLL couldn't resolve): match a trailing country name.
var CTRYCEN={
'united kingdom':[54.0,-2.0],'ireland':[53.4,-8.0],'france':[46.6,2.2],'germany':[51.2,10.4],'netherlands':[52.1,5.3],'belgium':[50.5,4.5],'switzerland':[46.8,8.2],'austria':[47.5,14.5],'italy':[42.8,12.8],'spain':[40.0,-4.0],'portugal':[39.5,-8.0],'sweden':[62.0,15.0],'norway':[62.0,10.0],'denmark':[56.0,10.0],'finland':[64.0,26.0],'poland':[52.0,19.5],'czech republic':[49.8,15.5],'czechia':[49.8,15.5],'slovakia':[48.7,19.5],'hungary':[47.2,19.5],'romania':[45.9,25.0],'bulgaria':[42.7,25.5],'greece':[39.0,22.0],'croatia':[45.1,15.5],'slovenia':[46.1,14.8],'serbia':[44.0,21.0],'bosnia and herzegovina':[43.9,17.7],'north macedonia':[41.6,21.7],'albania':[41.2,20.2],'montenegro':[42.7,19.4],'ukraine':[49.0,31.0],'belarus':[53.7,28.0],'moldova':[47.0,28.9],'russia':[61.5,105.0],'russian federation':[61.5,105.0],'estonia':[58.6,25.0],'latvia':[56.9,24.6],'lithuania':[55.2,23.9],'iceland':[65.0,-18.0],'luxembourg':[49.8,6.1],'malta':[35.9,14.5],'cyprus':[35.1,33.4],
'japan':[36.2,138.2],'south korea':[36.5,127.9],'korea, republic of':[36.5,127.9],'china':[35.0,103.0],'taiwan':[23.7,121.0],'philippines':[12.9,121.8],'thailand':[15.9,100.9],'vietnam':[16.0,108.0],'indonesia':[-2.5,118.0],'malaysia':[4.2,102.0],'singapore':[1.35,103.8],'india':[21.0,78.0],'pakistan':[30.4,69.3],'bangladesh':[23.7,90.4],'sri lanka':[7.9,80.8],'nepal':[28.4,84.1],'myanmar':[21.9,95.9],
'israel':[31.5,34.8],'turkey':[39.0,35.0],'saudi arabia':[24.0,45.0],'united arab emirates':[24.0,54.0],'kuwait':[29.3,47.5],'qatar':[25.3,51.2],'bahrain':[26.0,50.6],'oman':[21.5,55.9],'jordan':[31.2,36.5],'lebanon':[33.9,35.9],'iraq':[33.2,43.7],'iran':[32.4,53.7],'hong kong':[22.3,114.2],
'australia':[-25.0,133.0],'new zealand':[-41.0,174.0],'fiji':[-17.7,178.0],'papua new guinea':[-6.3,143.9],
'south africa':[-29.0,24.0],'egypt':[26.8,30.8],'nigeria':[9.1,8.7],'kenya':[0.0,37.9],'morocco':[31.8,-7.1],'algeria':[28.0,1.7],'tunisia':[33.9,9.5],'ghana':[7.9,-1.0],'ethiopia':[9.1,40.5],
'brazil':[-14.2,-51.9],'argentina':[-38.4,-63.6],'chile':[-35.7,-71.5],'colombia':[4.6,-74.3],'peru':[-9.2,-75.0],'venezuela':[6.4,-66.6],'ecuador':[-1.8,-78.2],'mexico':[23.6,-102.5],'costa rica':[9.7,-83.8],'panama':[8.5,-80.8],'uruguay':[-32.5,-55.8],'paraguay':[-23.4,-58.4],'bolivia':[-16.3,-63.6],'guatemala':[15.8,-90.2],'honduras':[15.2,-86.2],'el salvador':[13.8,-88.9],'nicaragua':[12.9,-85.2],
'puerto rico':[18.2,-66.6],'jamaica':[18.1,-77.3],'dominican republic':[18.7,-70.2],'bahamas':[24.3,-76.6],'trinidad and tobago':[10.7,-61.2],
'canada':[56.1,-106.3]   // belt-and-suspenders whole-country centroid, in case stateLL's province-code strip ever misses (a territory not in STCEN, an unexpected format, etc.)
};
function countryLL(r){var loc=(r.loc||'').toLowerCase().trim();if(!loc)return null;for(var k in CTRYCEN){if(loc.endsWith(k))return {ll:CTRYCEN[k],place:r.loc.trim(),exact:false,via:'country'};}return null;}
function resolveLL(r){
  if(placeMode==='home')return homeLL(r)||repLL(r)||stateLL(r)||countryLL(r);
  return repLL(r)||homeLL(r)||stateLL(r)||countryLL(r);
}
/* ---------- board: row age on the Pacific clock ---------- */
var _pacFmt=null;
function pacSecOfDay(ms){   // seconds since Pacific midnight at instant ms
  try{
    if(!_pacFmt)_pacFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Los_Angeles',hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});   // same options as the header clock's _hhmm()
    var p=_pacFmt.formatToParts(new Date(ms)),h=0,m=0,s=0;
    for(var i=0;i<p.length;i++){if(p[i].type==='hour')h=+p[i].value;else if(p[i].type==='minute')m=+p[i].value;else if(p[i].type==='second')s=+p[i].value;}
    return (h%24)*3600+m*60+s;   // %24: some engines print midnight as "24"
  }catch(e){var d=new Date(ms);return d.getHours()*3600+d.getMinutes()*60+d.getSeconds();}   // no Intl time zones: device clock, the old behaviour
}
var _pacNowAt=-1,_pacNowVal=0;
function _pacNow(ms){var k=Math.floor(ms/1000);if(k!==_pacNowAt){_pacNowAt=k;_pacNowVal=pacSecOfDay(k*1000);}return _pacNowVal;}   // once per second, not once per row
function _epochOrNull(v){if(typeof v!=='number'&&typeof v!=='string')return null;var n=+v;return (v!=null&&v!==''&&isFinite(n)&&n>1e9&&n<1e11)?n:null;}   // unix SECONDS only; anything else falls back to the `t` clock
function rowAgeAt(r,ms){
  if(!r)return null;
  if(r.now)return 0;
  if(typeof r.startEpoch==='number'&&isFinite(r.startEpoch)){var e=Math.floor(ms/1000-r.startEpoch);return e<0?0:e;}
  var m=String(r.t||'').match(/^(\d{1,2}):(\d{2}):(\d{2})/);if(!m)return null;
  var a=_pacNow(ms)-((+m[1])*3600+(+m[2])*60+(+m[3]));
  if(a<-120)a+=86400;   // heard before Pacific midnight, read after it
  if(a<0)a=0;           // up to 2 min "ahead": clock skew, not tomorrow
  return a;
}
function ageOpacity(sec){if(sec==null)return .85;if(sec<=300)return 1;if(sec>=1800)return .4;return 1-(sec-300)/1500*.6;}
/* ---------- board: map fit and clustering ---------- */
function fitPins(){
  if(!mapObj||!mapMk.length)return;
  // Bias the fit toward precisely-placed pins (repeater site / registered home city) so a single
  // worldwide/BrandMeister caller resolved only to a country centroid (found live: Kuwait, Indonesia,
  // Czech Republic) doesn't zoom the whole map out to a world view just to include one distant dot --
  // that pin is still there and clickable, it just doesn't drive the DEFAULT view. Falls back to every
  // pin if nothing precise is currently up (never leaves the map with nothing framed).
  var exactMk=mapMk.filter(function(m){return m._exact;});
  var useMk=exactMk.length?exactMk:mapMk;
  var pts=fitPts(), b=pts.length?L.latLngBounds(pts):L.featureGroup(useMk).getBounds(), one=pts.length?b.getNorthEast().equals(b.getSouthWest()):useMk.length===1;mapObj._prog=true;mapObj._fitted=true;   // app: fitPts
  if(one)mapObj.setView(b.getCenter(),8,{animate:false});   // app: one place, not one dot
  else mapObj.fitBounds(b,Object.assign(fitPad(),{maxZoom:10,animate:false}));   // app: clear the map buttons (fitPad)
  mapObj._fitted=true;userMoved=false;
  setTimeout(function(){mapObj._prog=false;
    if(mapOpen&&window.L)try{plotPins();}catch(e){}   // found live: clusterGroups() is zoom-dependent (latLngToLayerPoint), and this fit can land on the SAME zoom level as before -- a pure pan with no discrete zoom change, which never fires Leaflet's zoomend, so the corrective re-cluster that listener normally provides silently doesn't happen and the legend/grouping goes stale relative to where the map actually settled. Re-plotting here doesn't depend on that event firing at all. _fitted is already true by this point so this can't loop back into fitPins() again.
  },60);
}
// Merge groups whose markers would overlap at the current zoom, so nearby towns don't stack
// into an unclickable pile — they split apart as you zoom in.
function clusterGroups(list){
  if(!mapObj||list.length<2)return list.map(function(g){g.places={};g.places[g.place]=1;g.nplaces=1;return g;});
  var THRESH=COARSE?44:24;   // app: a finger's 44 px tap circles kept apart (see plotPins)
  list.sort(function(a,b){return b.rows.length-a.rows.length;});
  var cl=[];
  list.forEach(function(grp){
    var pt=mapObj.latLngToLayerPoint(L.latLng(grp.ll[0],grp.ll[1])),best=null,bd=THRESH;
    for(var i=0;i<cl.length;i++){var dx=cl[i].pt.x-pt.x,dy=cl[i].pt.y-pt.y,dd=Math.sqrt(dx*dx+dy*dy);if(dd<bd){bd=dd;best=cl[i];}}
    if(best){best.rows=best.rows.concat(grp.rows);best.places[grp.place]=1;}
    else{var o={};o[grp.place]=1;cl.push({ll:grp.ll,pt:pt,place:grp.place,exact:grp.exact,rows:grp.rows.slice(),places:o});}
  });
  cl.forEach(function(c){c.nplaces=Object.keys(c.places).length;});
  return cl;
}
/* ---------- board: talkgroup names -> BrandMeister numbers ---------- */
var TGMAP={'oregon':3141,'oregon 1':3141,'oregon central':31411,'or central':31411,'pnw regional':31771,'pnwr':31771,'pnw rgnl':31771,'bridge':3100,
  'tac 310':310,'tac 311':311,'tac 312':312,'tac 313':313,'tac 314':314,'tac 315':315,'tac 316':316,'tac 317':317,'tac 318':318,'tac 319':319,
  'washington':3153,'washington 1':3153,'idaho':3116,'idaho 1':3116,'montana':3130,'montana 2':3130,'utah':3149,'california':3106,'california 1':3106,
  'north am':93,'north america':93,'na bm':93,          // same TG (93), three names seen across the codeplug/BM feed
  'worldwide':91,'ww bm':91,                              // same TG (91) -- the mismatch that caused the original duplicate-row bug
  'worldwide english':913,'worldwide englsh':913,          // "englsh" = a literal typo in Christian's own codeplug, kept so it still resolves
  'europe':92,'asia':94,'australia / nz':95,'australia/nz':95,'aus nz':95};
function bmOf(tg){if(!tg)return 0;var k=String(tg).toLowerCase().trim();return Object.prototype.hasOwnProperty.call(TGMAP,k)?TGMAP[k]:0;}   // own keys only: a talkgroup named "constructor" is not a number (2026-11-10)
/* ---------- data: /snapshot poll ---------- */
// The board's normalisers read all four feeds on every redraw, whichever network is picked, so one row they can't read
// (a null, a number where a name belongs) would freeze every network. Rows are cleaned once as they arrive, and run
// through their normaliser here: a feed that still trips it keeps its last good copy while the others update.
var ROWKEY={hs:'lh',net:'rows',bm:'rows',tgif:'rows'}, NORM={hs:normHS,net:normNET,bm:normBM,tgif:normTGIF};
var TXT=['t','call','name','qth','loc','tg','tgname','tgid','rep','site','dmrid'];
function cleanFeed(k,val){ var out=Object.assign({},val), rk=ROWKEY[k], rows=[];
  arr(val[rk]).forEach(function(r){ if(!r||typeof r!=='object')return;   // a row that can't be cleaned is skipped, not the whole feed
    try{ var c=Object.assign({},r);
      TXT.forEach(function(x){ if(c[x]!=null&&typeof c[x]!=='string')c[x]=(typeof c[x]==='object'||typeof c[x]==='function')?'':String(c[x]); });
      if(c.cnt!=null&&typeof c.cnt!=='number')c.cnt=txCnt(c.cnt);
      rows.push(c); }catch(e){} });
  out[rk]=rows; NORM[k](out); return out; }
function applySnap(j){
  var nowS=srvNow(), f=(j&&j.feeds)||{}, sts=+(j&&j.ts), bad={};
  if(sts>1e9&&sts<1e11){ skewMs=Date.now()-sts*1000; nowS=sts*1000; }
  [['dmr','hs'],['pnw','net'],['bm','bm'],['tgif','tgif']].forEach(function(p){   // tgif: absent on an older dmrfeed, which is null here
    var name=p[0], val=f[name];
    if(!val){ feeds[p[1]]=null; return; }          // that collector hasn't published since dmrfeed last restarted
    try{   // one feed the code can't read doesn't stop the others from updating
      val=cleanFeed(p[1],val);
      var sig=_feedSig(val), prev=_feedSeen[name];
      var changedAt=(prev&&prev.sig===sig&&prev.changedAt)?prev.changedAt:nowS;
      var trueAge=_contentAgeSec(name,val); if(trueAge!=null)changedAt=Math.min(changedAt,nowS-trueAge*1000);
      // Arrival = when the COLLECTOR last published (its own ts, server clock), not when this phone fetched it: /snapshot
      // keeps handing back the last state for ever, so a dead collector would otherwise look fresh every 15 s.
      var vts=+val.ts, at=(vts>1e9&&vts<1e11)?Math.min(nowS,vts*1000):nowS;
      _feedSeen[name]={at:at,sig:sig,changedAt:changedAt};
      feeds[p[1]]=val;
    }catch(e){ bad[p[1]]=true; try{ console.error('lastheard snapshot',name,e); }catch(e2){} }
  });
  badFeeds=bad;
  try{ localStorage.setItem(SEEN_KEY,JSON.stringify(_feedSeen)); }catch(e){}
}
function schedule(ms){ if(pollT)clearTimeout(pollT); pollT=null; if(view)pollT=setTimeout(poll,ms); }
function poll(){
  if(pollT){ clearTimeout(pollT); pollT=null; }   // called early, its own timer must not fire too: that is a second chain
  if(!view||inFlight||paused)return;              // paused, only wake() or a fresh show() starts it again (not 'online')
  // the next touch starts it again (noteTouch). Not while refused: a 401 is tiny, and asking once a minute is what lets
  // that clear by itself once the server is back up, with nobody touching the phone.
  if(!denied&&Date.now()-lastTouch>IDLE_MS){ paused=true; safeRender(); return; }
  var u=firebase.auth().currentUser;
  if(!u){ lastErr='signin'; waking=wakeDraw=false; safeRender(); return; }
  inFlight=true; var g=gen;      // gen: an answer asked for by an account that has since signed out is thrown away (reset)
  var ac=(typeof AbortController==='function')?new AbortController():null, to=setTimeout(function(){ if(ac)ac.abort(); },FETCH_MS);
  u.getIdToken(n401===1).then(function(tok){                       // after the first 401, ask once with a fresh token
    return fetch(FEED+'/snapshot?token='+encodeURIComponent(tok),{cache:'no-store',signal:ac?ac.signal:undefined});
  }).then(function(r){
    if(r.status===401||r.status===403){ var e=new Error('denied'); e.code=401; throw e; }
    if(!r.ok){ var e2=new Error('http '+r.status); e2.code=r.status; throw e2; }
    return r.json();
  }).then(function(j){
    clearTimeout(to); if(g!==gen)return; inFlight=false; waking=false; fails=0; n401=0; denied=false; lastErr=null; lastOk=Date.now();
    schedule(POLL_MS);                 // first, so a snapshot that trips the drawing code can't stop the updates
    applySnap(j); if(wakeDraw)drawNow(); else renderSoon();
  }).catch(function(e){
    clearTimeout(to); if(g!==gen)return; inFlight=false; waking=false; fails++; lastErr=(e&&e.code)||'net'; n401=(lastErr===401)?n401+1:0;
    // Refused twice in a row, the second time with a fresh token. dmrfeed answers 401 for "not on the list" AND for its
    // own sign-in checks not being ready (after a .151 restart), so the words allow for both and it keeps asking once a minute.
    if(n401>=2)denied=true;
    schedule(denied?60000:lastErr===401?500:Math.min(60000,POLL_MS*fails));
    if(wakeDraw)drawNow(); else renderSoon();   // held like any poll redraw: on weak signal the status line grows on every failed try
  });
}
// fromPoll: a poll's (or a repaint's) redraw, which leaves an open map popup alone; anything the user did passes nothing
function safeRender(fromPoll){ var was=renderErr;
  try{ render(fromPoll); renderErr=false; if(was&&window.heardViewShown)setTimeout(heardViewShown,0); }
  catch(e){ renderErr=true; try{ console.error('lastheard',e); }catch(e2){} if(!was&&window.heardDown)setTimeout(heardDown,0); } }   // index.html then lists this app's own calls instead
// A poll redraw waits HOLD_MS after the last touch while anything tappable is on screen (rows, or the chips and Show all
// over a search that matches nobody). Nothing to move yet means nothing to hold, and the tap that opened the view doesn't
// count (show() clears holdAt): the first data is drawn the moment it arrives.
function renderSoon(){ if(renderT){ clearTimeout(renderT); renderT=null; }
  var w=HOLD_MS-(Date.now()-holdAt); if(w>0&&(shownRows.length||lastC.all.length)){ renderT=setTimeout(renderSoon,w); return; }
  safeRender(true); }
// the first draw after a wake is the one that tap asked for: more taps while it is on its way don't hold it back
function drawNow(){ wakeDraw=false; if(renderT){ clearTimeout(renderT); renderT=null; } safeRender(true); }
function noteTouch(e){
  if(e&&e.type==='scroll'&&Date.now()-lastRenderAt<300)return;   // the browser's own scroll when a redraw shortened the page
  lastTouch=holdAt=Date.now();
  if(paused&&view&&!wakeT&&!(e&&e.type==='pointerdown'))wakeT=setTimeout(wake,120); }
// Woken after the tap has landed (pointerup + 120 ms, past its click): the paused line answers "Updating…" in place,
// until the fresh data replaces it (waking: a repaint meanwhile
// keeps it). A tap that was leaving for another tab (hide) fetches nothing.
function wake(){ wakeT=null; if(!paused||!view)return; paused=false; waking=wakeDraw=true; holdAt=0;
  renderStat();
  if(!inFlight)poll(); }
// "Talking now" only from fresh data: someone keyed when the updates paused, when the connection dropped or when that
// network's collector died would otherwise stay on top in green for as long as that lasts
var LIVE_MS=300000, FEEDKEY={hs:'dmr',net:'pnw',bm:'bm',tgif:'tgif'};
function liveOk(){ return !paused&&!waking&&!lastErr&&!denied&&Date.now()-lastOk<45000; }
function feedLive(k){ var f=feeds[k], s=_feedSeen[FEEDKEY[k]]; return liveOk()&&!!f&&f.online!==false&&!!s&&srvNow()-s.at<LIVE_MS; }

/* ---------- one list out of this app's calls and the four feeds ----------
   A row: who, name, loc, rep (feed), ch = the channel's name, net + tg only when both are certain ("Go to channel" uses them:
   the PNWDigital feed sends a name and no number), cid = net:tg, lo..hi = when it was heard (server clock, ms), now, srcs, own. */
var LNET={el:1,ysf:1,asl:1}, NETSRC={pnw:'net',bm:'bm',tgif:'tgif'};
var USST={ALABAMA:'AL',ALASKA:'AK',ARIZONA:'AZ',ARKANSAS:'AR',CALIFORNIA:'CA',COLORADO:'CO',CONNECTICUT:'CT',DELAWARE:'DE','DISTRICT OF COLUMBIA':'DC',FLORIDA:'FL',GEORGIA:'GA',HAWAII:'HI',IDAHO:'ID',ILLINOIS:'IL',INDIANA:'IN',IOWA:'IA',KANSAS:'KS',KENTUCKY:'KY',LOUISIANA:'LA',MAINE:'ME',MARYLAND:'MD',MASSACHUSETTS:'MA',MICHIGAN:'MI',MINNESOTA:'MN',MISSISSIPPI:'MS',MISSOURI:'MO',MONTANA:'MT',NEBRASKA:'NE',NEVADA:'NV','NEW HAMPSHIRE':'NH','NEW JERSEY':'NJ','NEW MEXICO':'NM','NEW YORK':'NY','NORTH CAROLINA':'NC','NORTH DAKOTA':'ND',OHIO:'OH',OKLAHOMA:'OK',OREGON:'OR',PENNSYLVANIA:'PA','RHODE ISLAND':'RI','SOUTH CAROLINA':'SC','SOUTH DAKOTA':'SD',TENNESSEE:'TN',TEXAS:'TX',UTAH:'UT',VERMONT:'VT',VIRGINIA:'VA',WASHINGTON:'WA','WEST VIRGINIA':'WV',WISCONSIN:'WI',WYOMING:'WY',
  'BRITISH COLUMBIA':'BC',ALBERTA:'AB',SASKATCHEWAN:'SK',MANITOBA:'MB',ONTARIO:'ON',QUEBEC:'QC','NEW BRUNSWICK':'NB','NOVA SCOTIA':'NS','PRINCE EDWARD ISLAND':'PE','NEWFOUNDLAND AND LABRADOR':'NL',YUKON:'YT'};
// "Bend, Oregon" (radioid.net's spelling) -> "Bend, OR", the form the board's city table and state centres read
function locAbbr(q){ var m=/^(.*\S)\s*,\s*([A-Za-z .]+)$/.exec(q||''); if(!m)return q||''; var c=USST[m[2].trim().toUpperCase()]; return c?m[1]+', '+c:q; }
function townOf(q){ return locAbbr(String(q||'').replace(/,\s*(United States|USA)\s*$/i,'')).replace(/,\s*([A-Z]{2})$/,' $1'); }
// what the map tables read: "Boise, Idaho, United States" -> "Boise, ID", "Idaho, United States" -> "ID"
function locOf(q){ var s=String(q||''), c=s.replace(/,\s*(United States|USA)\s*$/i,''); return (c!==s&&USST[c.trim().toUpperCase()])||locAbbr(c); }
function chName(net,tg,raw){ try{ return tx(heardChan(net,tg,raw),80); }catch(e){ return raw||(tg?'TG '+tg:'?'); } }
/* The hotspot writes TGIF 33611 as 5033611 and the private 33611 as 7033611; any other number on it could be more than one network.
   Its other 7xxxxxx numbers are private talkgroups too: good enough to compare by (cid) and to name, not to go to. */
function chanOf(k,num){ var n=/^\d{1,8}$/.test(num)?+num:0; if(!n||k==='net')return {net:'',tg:0,id:''};
  if(k==='bm'||k==='tgif')return {net:k,tg:n,id:k+':'+n};
  if(n>5000000&&n<6000000)return {net:'tgif',tg:n-5000000,id:'tgif:'+(n-5000000)}; if(n===7033611)return {net:'holden',tg:33611,id:'holden:33611'};
  if(n>7000000&&n<8000000)return {net:'',tg:0,id:'holden:'+(n-7000000),priv:n-7000000}; return {net:'',tg:0,id:''}; }
/* a channel's name to compare by: "PNW Regional (BrandMeister)" is "PNW Regional" */
function normCh(s){ s=String(s||''); return (s.replace(/\s*\([^()]*\)\s*$/,'')||s).toUpperCase().replace(/[^A-Z0-9]+/g,''); }
/* These three share their talkgroup numbers. The same number there is the same talkgroup when a name says so too */
var BMF={pnw:1,bm:1,bctrbo:1}, NUMCH=/^(TG|Node|Reflector) (\d+|\?)$/;
function sameChan(a,b){
  if(a.cid&&b.cid)return a.cid===b.cid||!!(BMF[a.net]&&BMF[b.net]&&a.net!==b.net&&a.tg===b.tg&&(bmOf(a.raw)===a.tg||bmOf(b.raw)===a.tg||normCh(a.ch)===normCh(b.ch)));
  if(a.num&&b.num&&a.num===b.num)return true;   // the hotspot's bare number, or a PNWDigital name that is a BrandMeister talkgroup
  var x=normCh(a.ch); return !!x&&x===normCh(b.ch); }
/* when a feed row was heard, ms (server clock). A bare clock time is read against when its feed was published, not against now:
   the rows of a collector that died yesterday are yesterday's. A start more than 2 minutes in the future is no time at all. */
function pubAt(k,now){ var t=+(feeds[k]&&feeds[k].ts), s=_feedSeen[FEEDKEY[k]]; return t>1e9&&t<1e11?Math.min(now,t*1000):s&&s.at?Math.min(now,s.at):now; }
function rowMs(r,now,pub){ var e=r.startEpoch; if(typeof e==='number')return e*1000>now+120000?null:Math.min(e*1000,pub);
  var a=rowAgeAt({t:r.t},pub); return a==null?null:Math.floor(pub/1000)*1000-a*1000; }
var STUCK_MS=600000;   // no real call lasts ten minutes: one still marked "now" after that is one whose end was never reported (as on the PC)
function ownRows(now){ var a=[]; try{ a=heardOwn()||[]; }catch(e){}
  return _rows(a,function(h){ var hi=h.now?now:Math.min(now,h.last-skewMs), sr={}, ch=tx(h.chan,80); if(!(hi>0)||!h.who)throw 0; if(NETSRC[h.net])sr[NETSRC[h.net]]=1;
    return {who:tx(h.who,32).toUpperCase(),dmrid:!LNET[h.net]&&/^\d{5,9}$/.test(h.who)?h.who:'',name:tx(h.name,64),loc:tx(h.qth,96),rep:'',ch:ch,raw:ch,net:h.net,tg:+h.tg||0,cid:h.net+':'+h.tg,num:BMF[h.net]&&+h.tg?String(+h.tg):'',lo:Math.min(hi,h.at-skewMs),hi:hi,now:!!h.now,cs:{},srcs:sr,own:true}; }); }
function feedRows(k,now){ if(!feeds[k])return []; var live=feedLive(k), pub=pubAt(k,now), rows; try{ rows=NORM[k](feeds[k]); }catch(e){ badFeeds[k]=true; return []; }
  return _rows(rows,function(r){ var who=r.call||r.dmrid, c=chanOf(k,r.tgid), s=rowMs(r,now,pub), on=r.now&&live&&!(s!=null&&now-s>STUCK_MS), sr={}, cs={}; if(!who||who==='?')throw 0; sr[k]=1; cs[k]=r.cnt;
    var ch=chName(c.priv?'holden':c.net,c.priv||c.tg,r.tg||r.tgid), bmn=k==='net'?bmOf(r.tg):0;
    return {who:who,dmrid:r.dmrid,name:r.name,loc:r.loc,rep:k==='bm'||/bm.*sourc/i.test(r.rep)||/^BM-/i.test(r.site||'')?'':r.rep,ch:ch,raw:r.tg,net:c.net,tg:c.tg,cid:c.id,num:bmn?String(bmn):r.tgid||'',lo:s==null?(on?now:null):s,hi:on?now:s,now:on,cs:cs,srcs:sr,own:false}; }); }
/* the same person on the same channel within two minutes is one call, whoever reported it. A run of overs is one row, as on the PNW feed */
var NEAR_MS=120000;
function near(a,b){ if(a.now&&b.now)return true; if(a.hi==null||b.hi==null)return a.hi==null&&b.hi==null; return a.hi>=b.lo-NEAR_MS&&a.lo<=b.hi+NEAR_MS; }
function join(g,r){ if(/^\d+$/.test(g.who)&&!/^\d+$/.test(r.who))g.who=r.who;
  ['name','loc','rep','dmrid','num'].forEach(function(k){ if(!g[k])g[k]=r[k]; });
  var ch=[g.ch,r.ch];
  if(r.own||(!g.cid&&r.cid)){ if(!(g.own&&g.cid)){ g.net=r.net; g.tg=r.tg; g.cid=r.cid; g.ch=r.ch; } }
  if(NUMCH.test(g.ch))g.ch=ch.filter(function(x){ return x&&!NUMCH.test(x); })[0]||g.ch;   // this app has no name for it, but a feed does
  if(r.lo!=null){ g.lo=g.lo==null?r.lo:Math.min(g.lo,r.lo); g.hi=g.hi==null?r.hi:Math.max(g.hi,r.hi); }
  Object.keys(r.srcs).forEach(function(k){ g.srcs[k]=1; }); Object.keys(r.cs).forEach(function(k){ g.cs[k]=(g.cs[k]||0)+r.cs[k]; });
  g.now=g.now||r.now; g.own=g.own||r.own; }
function allRows(){ var now=srvNow(), out=[], by={}, list=ownRows(now);
  ['net','hs','bm','tgif'].forEach(function(k){ list=list.concat(feedRows(k,now)); });
  list=list.map(function(r,i){ return {r:r,i:i}; }).sort(function(a,b){ return (b.r.now-a.r.now)||((b.r.hi||0)-(a.r.hi||0))||a.i-b.i; });
  list.forEach(function(x){ var r=x.r, c='c'+r.who, d=r.dmrid?'d'+r.dmrid:'', g=(by[c]||[]).concat(d&&by[d]||[]).filter(function(q){ return sameChan(q,r)&&near(q,r); })[0];
    if(g){ join(g,r); r=g; c='c'+g.who; d=g.dmrid?'d'+g.dmrid:''; } else out.push(r);
    [c,d].forEach(function(k){ if(k&&(by[k]=by[k]||[]).indexOf(r)<0)by[k].push(r); }); });
  out.sort(function(a,b){ return (b.now-a.now)||((b.hi||0)-(a.hi||0)); });
  var real={}; out.forEach(function(r){ if(r.cid&&!real[r.cid]&&!NUMCH.test(r.ch))real[r.cid]=r.ch; }); out.forEach(function(r){ if(NUMCH.test(r.ch)&&real[r.cid])r.ch=real[r.cid]; });   // one channel, one name
  nameRows(out); out.forEach(function(r){ r.ck=ckOf(r); if(r.ck.charAt(0)==='n')numOf[normCh(r.ch)]=r.ck; });
  out.forEach(function(r){ var p=resolveLL(Object.assign({},r,{loc:locOf(r.loc)})), hs=Object.keys(r.srcs), n=0; if(r.ck.charAt(0)==='t')r.ck=numOf[r.ck.slice(1)]||r.ck; r.town=townOf(r.loc); r.ms=r.hi; r.pl=p; r.place=!!p; Object.keys(r.cs).forEach(function(k){ n=Math.max(n,r.cs[k]); });
    r.more=[]; var v=repText(r); if(v)r.more.push(v); if(hs.length)r.more.push('Heard on '+names(hs)+(n>1?', '+n+' times':'')); });
  return out; }
/* the talkgroup a row is counted and filtered under. PNWDigital, BrandMeister and the hotspot's bare numbers are the same talkgroups.
   A name whose number shows up later (numOf) moves to that number, and a filter on it moves along (compute) */
var numOf={};
function ckOf(r){ var n=BMF[r.net]?r.tg:r.cid?0:r.num; return n?'n'+n:r.cid?'c'+r.cid:'t'+normCh(r.ch); }
/* a row keeps its id while its call goes on (its time moves with every over), so the list, the sheet and the map's box can follow it */
var rowIds=[], rowN=0;
function nameRows(rows){ var pairs=[], used={}; rows.forEach(function(r){ r.id='';
    rowIds.forEach(function(o){ if(o.who===r.who&&(o.cid===r.cid||o.ch===r.ch)){ var d=Math.abs((o.hi||0)-(r.hi||0)); if(d<=600000||o.hi==null)pairs.push({r:r,o:o,d:d}); } }); });
  pairs.sort(function(a,b){ return a.d-b.d; }).forEach(function(p){ if(!p.r.id&&!used[p.o.id]){ p.r.id=p.o.id; used[p.o.id]=1; } });
  rows.forEach(function(r){ if(!r.id)r.id='r'+(++rowN); }); rowIds=rows.map(function(r){ return {id:r.id,who:r.who,cid:r.cid,ch:r.ch,hi:r.hi}; }); }
/* the row that o is now: the same call, else that person's newest on that channel, else (loose) that person's newest */
function findRow(o,loose){ var a=lastC.all; return a.filter(function(r){ return r.id===o.id; })[0]||a.filter(function(r){ return r.who===o.who&&(r.ch===o.ch||(!!r.cid&&r.cid===o.cid))&&(loose||Math.abs((r.hi||0)-(o.ms||0))<600000); })[0]||(loose&&a.filter(function(r){ return r.who===o.who; })[0])||null; }

/* ---------- what's on screen ---------- */
var SRCS=[['all','All'],['own','This app'],['net','PNW'],['bm','BM'],['tgif','TGIF'],['hs','Hotspot'],['link','Links']];
var SRCNAME={net:'PNW',bm:'BM',tgif:'TGIF',hs:'the hotspot'};
var SRCONLY={own:'this app’s calls',net:'PNW',bm:'BrandMeister',tgif:'TGIF',hs:'the hotspot',link:'YSF, EchoLink and AllStar'};
function inSrc(r){ return src==='all'||(src==='own'?r.own:src==='link'?!!LNET[r.net]:!!r.srcs[src]); }
function compute(){
  var all=allRows(), q=query.trim().toLowerCase(), hidden=0;
  if(tgFilter&&tgFilter.charAt(0)==='t')tgFilter=numOf[tgFilter.slice(1)]||tgFilter;
  shownRows=all.filter(function(r){
    if(inSrc(r)&&(!tgFilter||r.ck===tgFilter)&&(!q||(r.who+' '+r.name+' '+r.loc+' '+r.town+' '+r.ch+' '+r.rep).toLowerCase().indexOf(q)>=0))return true;
    hidden++; return false; });
  return (lastC={all:all,hidden:hidden});
}
function rowAgeSec(r){ return r.hi==null?null:Math.max(0,(srvNow()-r.hi)/1000); }
function repText(r){ if(!r.rep)return '';
  if(isHotspotRep(r.rep)){ var hn=hsName(r.rep); return 'Through a hotspot'+(hn?' ('+hn+')':''); }
  var s=r.rep.split(/\s+[-–—]\s+/); return 'Through '+s.slice(0,Math.max(1,s.length-1)).join(' – ')+(s.length>1?' ('+(s[s.length-1]||'').trim().split(/\s+/)[0]+')':''); }

function render(fromPoll){
  if(!view)return; lastRenderAt=Date.now();
  var c=compute(); renderStat(); renderFilter(c);
  if(view==='list')renderList(c);
  else{ renderPan(); if(sizeMap()&&mapObj)mapObj.invalidateSize(); plotPins(fromPoll===true); }   // a line above the map that came or went moves its top
  try{ heardDrawn(function(o){ return findRow(o); }); }catch(e){}
}
/* one short line about what is missing, or nothing at all. It holds no ages: a line that changed at every poll would be read out at every poll */
function dur(sec){ var m=Math.max(1,Math.round(sec/60)); return m<60?m+' min':Math.round(m/60)+' h'; }
function statText(){ var off=''; try{ off=heardMon(); }catch(e){}
  var now=srvNow();
  function w(t){ return off?off+' '+t:t; }
  if(src==='own'||src==='link')return off;
  if(denied)return w('No network calls for your account right now. If that lasts, ask for them to be turned on.');
  if(lastErr==='signin')return w('Sign in to see the network calls.');
  if(paused)return w('Paused to save data. Tap anywhere to go on.');
  if(waking)return w('Updating…');
  if(!lastOk)return w(lastErr?'Can’t reach the network calls. Trying again.':'Getting the network calls…');
  if(lastErr)return w('Can’t reach the network calls. Trying again. The ones you see may be old.');
  var ks=src==='all'?['net','bm','tgif','hs']:[src], none=ks.filter(function(k){ return !feeds[k]; }), bad=ks.filter(function(k){ return badFeeds[k]; });
  if(bad.length)return w('Some of the newest calls on '+names(bad)+' can’t be read, so some may be missing.');
  if(none.length===ks.length)return w('The networks have not sent anything yet.');
  var down=ks.filter(function(k){ var s=_feedSeen[FEEDKEY[k]]; return !feeds[k]||feeds[k].online===false||!s||now-s.at>STALL_MS; });   // nothing at all since the server started counts too
  if(down.length)return w('Nothing new is coming from '+names(down)+' right now.');
  var ch=ks.map(function(k){ return feeds[k]&&_feedSeen[FEEDKEY[k]]; }).filter(Boolean).map(function(s){ return now-s.changedAt; });
  if(Math.min.apply(null,ch)>FROZEN_MS)return w('No new network calls for hours. It may be quiet, or the list may be stuck.');
  return off; }
function names(ks){ var n=ks.map(function(k){ return SRCNAME[k]; }); return n.length>1?n.slice(0,-1).join(', ')+' and '+n[n.length-1]:n[0]; }
function renderStat(){ put($id('lhstat'),statText()); }
// The filter and the search are never invisible, in either view: say what is shown, with the way out right there
function renderFilter(c){ var f=$id('lhfilt'), q=query.trim(), on=src!=='all'||!!tgFilter||!!q, what=[], b=$id('hvfilt'), s=$id('lhsrc');
  [].forEach.call(s.children,function(x){ x.setAttribute('aria-pressed',String(x.dataset.src===src)); });
  $id('lhfp').hidden=!fpOpen; if(b){ b.setAttribute('aria-expanded',String(fpOpen)); b.classList.toggle('on',on); }
  if(src!=='all')what.push(SRCONLY[src]); if(tgFilter)what.push(tgName||'one talkgroup'); if(q)what.push('“'+q+'”');
  f.hidden=!on; if(on)put(f.firstChild,'Showing only '+what.join(', ')+'.');
  $id('lhqf').hidden=$id('lhlive').hidden=view!=='list'; if(fpOpen&&view==='list')renderLive(c); }
/* the list */
function emptyText(c){ if(shownRows.length)return ''; if(c.all.length)return 'Nothing matches. Tap Show all.';
  return !lastOk&&!lastErr&&src!=='own'&&src!=='link'?'':'No call reported yet.'; }
function renderList(c){ var msg=emptyText(c), e=$id('lhempty'), more=$id('lhmore'), n=shownRows.length;
  heardList($id('lhlist'),shownRows.slice(0,lim)); e.hidden=!msg; put(e,msg);
  more.hidden=n<=lim; put(more,'Show '+Math.min(PAGE_ROWS,n-lim)+' more'); put($id('lhnote'),n?'Times are 24-hour, Pacific.':''); }
// the talkgroups of the last 60 min, newest 12 and newest first (the keys start with a letter: bare numbers would be put in number order), over the network picked above. Tap = only that one, tap again = all
function renderLive(c){ var g={}, strip=$id('lhchips'), sl=strip.scrollLeft, ae=document.activeElement, fk=strip.contains(ae)?ae.dataset.tg:null;
  c.all.forEach(function(r){ var a=rowAgeSec(r); if(a==null||a>3600||!inSrc(r)||/^(n|ctgif:|cholden:)4000$/.test(r.ck))return;   // 4000 is the disconnect command
      var x=g[r.ck]=g[r.ck]||{ck:r.ck,ch:r.ch,now:false,who:{}}; if(r.now)x.now=true; x.who[r.who]=1; });
  var ks=Object.keys(g).slice(0,12), sig=ks.map(function(k){ return k+g[k].now+Object.keys(g[k].who).length; }).join()+tgFilter; $id('lhlive').hidden=!ks.length; if(sig===strip.dataset.sig)return; strip.dataset.sig=sig; strip.textContent='';
  ks.forEach(function(k){ var x=g[k], n=Object.keys(x.who).length, b=btn('lhchip',null,'tg'); b.dataset.tg=k; b.dataset.tgn=x.ch; b.setAttribute('aria-pressed',String(tgFilter===k));
    b.appendChild(el('b',null,x.ch)); b.appendChild(el('span',x.now?'on':null,x.now?'Talking now':n===1?'1 person':n+' people')); strip.appendChild(b); if(k===fk)b.focus({preventScroll:true}); });
  strip.scrollLeft=sl; }

/* ---------- map ---------- */
var BASE_KEY='hd2_mapbase', BASE_LBL={voyager:'Streets',positron:'Light',dark:'Dark'};
var baseIdx=(function(){ var s='positron'; try{ s=localStorage.getItem(BASE_KEY)||s; }catch(e){} for(var i=0;i<BASEMAPS.length;i++)if(BASEMAPS[i].k===s)return i; return 1; })();   // the light one, as on the drawing, until he picks another
// One stylesheet link at a time. One that failed removes itself and is asked for again 10 s later while the map is on
// screen: kept in <head>, it would block every retry, and a map built without leaflet.css is a jumble of tiles.
// One retry timer each for the stylesheet and the script: every failure starting its own would multiply them for as long
// as the map sits open with no connection.
var cssT=null, leafT=null;
function ensureCss(){ if($id('lhleafcss'))return;
  var c=document.createElement('link'); c.id='lhleafcss'; c.rel='stylesheet'; c.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  c.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; c.crossOrigin='';
  c.onload=function(){ if(mapObj)mapObj.invalidateSize(); };
  c.onerror=function(){ c.remove(); if(!cssT)cssT=setTimeout(function(){ cssT=null; if(view==='map')ensureCss(); },10000); };
  document.head.appendChild(c); }
function ensureLeaflet(cb){
  ensureCss();
  if(window.L&&window.L.map){ cb(); return; }
  if(leafletState===1)return; leafletState=1;
  var s=document.createElement('script'); s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  s.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; s.crossOrigin='';
  var done=false, stall=setTimeout(fail,20000);   // a download that hangs counts as a failure, so the map is never blank and silent
  function fail(){ if(done)return; done=true; clearTimeout(stall); leafletState=0; leafletFailAt=Date.now(); s.remove();
    var m=$id('lhmapmsg'); if(m){ m.hidden=false; m.textContent='The map couldn’t load. Trying again in a few seconds.'; sizeMap(); }
    if(!leafT)leafT=setTimeout(function(){ leafT=null; if(view==='map'&&!mapObj)showMap(); },10500); }
  s.onload=function(){ if(done)return; done=true; clearTimeout(stall); leafletState=0; cb(); };
  s.onerror=fail;
  document.head.appendChild(s); }
function applyBase(){ if(!mapObj)return; if(tileLyr){ mapObj.removeLayer(tileLyr); tileLyr=null; }
  var bm=BASEMAPS[baseIdx]||BASEMAPS[1]; $id('lhmap').classList.toggle('lhdark',bm.k==='dark'); var ls=[L.tileLayer(bm.url,{maxZoom:18,maxNativeZoom:bm.nz,zIndex:1,attribution:BASE_ATTR})];
  if(bm.ref)ls.push(L.tileLayer(bm.ref,{maxZoom:18,maxNativeZoom:bm.nz,zIndex:2}));
  tileLyr=L.layerGroup(ls).addTo(mapObj);
  var b=$id('lhbase'); if(b){ b.textContent=BASE_LBL[bm.k]||'Style'; b.setAttribute('aria-label','Map style: '+(BASE_LBL[bm.k]||bm.k)+'. Tap to change.'); } }
function cycleBase(){ baseIdx=(baseIdx+1)%BASEMAPS.length; try{ localStorage.setItem(BASE_KEY,BASEMAPS[baseIdx].k); }catch(e){} applyBase(); }
function fitReset(){ userMoved=false; fitAll=true; if(mapObj)mapObj._fitted=false; plotPins(); }
// The map fills the space between its top edge and the box under it, which ends at the tab bar, so the page never has to
// scroll: Leaflet takes every swipe that lands on the map, so a map taller than the screen would trap the finger.
// Measured from the map's place on the page, not on the screen, so a page that has scrolled doesn't grow it. Never under
// 180 px: on a very low screen the page scrolls instead. On a wide screen the tabs are at the top, so the window's edge counts.
// True when the height changed.
// A phone held sideways has the box beside the map (CSS below), so it takes nothing off the height.
function roomEnd(){ var tb=$id('tabbar'), tr=(tb&&!tb.hidden)?tb.getBoundingClientRect():null; return (tr&&tr.height&&tr.top>window.innerHeight/2)?tr.top:window.innerHeight; }
function sizeMap(){ var m=$id('lhmap'), pn=$id('lhpan'); if(!m||m.offsetParent===null)return false;
  var beside=getComputedStyle($id('hv-map')).display==='grid';
  var top=m.getBoundingClientRect().top+(window.pageYOffset||0), h=Math.max(180,Math.round(roomEnd()-top-(beside?-10:pn.offsetHeight)-20));
  m.style.setProperty('--lhh',h+'px');   // the open key's panel stays inside the map
  if(m.style.height===h+'px')return false; m.style.height=h+'px'; return true; }
// what Fit frames (board fitPins, patched): the places of the precisely-placed stations, or of everyone when nobody is
// precise, as plotPins last saw them before merging into dots. Merging depends on the zoom; these don't.
// The first look is at the Northwest when anyone is there (BrandMeister reaches the whole world); the Fit button frames everyone.
var fitLL=[], fitAll=false;
function fitPts(){ var n=fitAll?[]:fitLL.filter(function(p){ return p[0]>40&&p[0]<52&&p[1]>-127&&p[1]<-110; }); return n.length?n:fitLL; }
function fitPad(){ return {paddingTopLeft:[30,30],paddingBottomRight:[70,64]}; }   // room for the names on the right and the buttons below
function mapCtl(pos,build){ var C=L.Control.extend({options:{position:pos},onAdd:function(){ var d=L.DomUtil.create('div','lhctl'); build(d); L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d); return d; }}); return new C(); }
function initMap(){
  if(mapObj)return;
  // zoom buttons only with a mouse: a phone pinches
  var coarse=false, still=false; try{ coarse=matchMedia('(pointer: coarse)').matches; still=matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
  // trackResize off: Leaflet's own resize handler also runs while the map is hidden and then remembers a 0×0 map;
  // the app's resize handler (in build) and showMap re-measure it only while it is on screen
  mapObj=L.map('lhmap',{zoomControl:!coarse,zoomAnimation:!still,fadeAnimation:!still,markerZoomAnimation:!still,trackResize:false}).setView([44.0,-120.5],6);
  mapObj.attributionControl.setPrefix('');
  mapCtl('bottomright',function(d){   // bottom row, next to the key: the top stays clear
    var b=L.DomUtil.create('button','lhmbtn',d); b.type='button'; b.id='lhbase'; b.onclick=cycleBase;
    var f=L.DomUtil.create('button','lhmbtn',d); f.type='button'; f.textContent='Fit'; f.setAttribute('aria-label','Fit the map to everyone heard'); f.onclick=fitReset; }).addTo(mapObj);
  mapCtl('bottomleft',function(d){ d.id='lhkey'; }).addTo(mapObj);
  var np=mapObj.createPane('lhnames'); np.style.zIndex=610; np.style.pointerEvents='none'; np.setAttribute('aria-hidden','true');   // above the dots; a tap goes through to them
  applyBase();
  mapObj.on('dragstart',function(){ userMoved=true; });
  mapObj.on('zoomstart',function(){ np.textContent=''; if(!mapObj._prog)userMoved=true; });
  mapObj.on('zoomend',function(){ plotPins(); });
  mapObj.on('moveend',placeNames);
  mapObj.on('popupopen',function(){ popOpen=true; $id('lhmap').classList.add('lhpopopen'); });   // family pins only: a station's details are in the box under the map
  mapObj.on('popupclose',function(){ popOpen=false; $id('lhmap').classList.remove('lhpopopen'); setTimeout(function(){ plotPins(true); },0); });
  renderKey();
}
var keyOpen=false; try{ keyOpen=localStorage.getItem('hd2_mapkey')==='1'; }catch(e){}
var lastCount=null;
// counts people, as every dot does (a station heard on two talkgroups is one station, not two)
function renderKey(){ var k=$id('lhkey'); if(!k)return;
  var ae=document.activeElement, hadF=!!(ae&&k.contains&&k.contains(ae)); k.textContent='';   // rebuilt on every redraw: keep its focus
  // the count is hidden on a narrow map (.lhkn), where it would run under Style; it stays in the button's name
  var cnt=lastCount==null?'':(lastCount+(lastCount===1?' station':' stations'));
  var t=btn('lhkeyb','Key'); if(cnt)t.appendChild(el('span','lhkn',' · '+cnt)); t.appendChild(document.createTextNode(keyOpen?' ▾':' ▸'));
  t.setAttribute('aria-label',cnt?'Key, '+cnt:'Key'); t.setAttribute('aria-expanded',String(keyOpen));
  t.onclick=function(){ keyOpen=!keyOpen; try{ localStorage.setItem('hd2_mapkey',keyOpen?'1':'0'); }catch(e){} renderKey(); placeNames(); }; k.appendChild(t);
  if(hadF){ try{ t.focus({preventScroll:true}); }catch(e){} }
  if(!keyOpen)return;
  // one panel above the button, no taller than the map: it scrolls if it must
  var p=el('div','lhkrows'); k.appendChild(p);
  [['now','Red with a ring: talking now'],['','Blue: heard'],['ap','Dashed: only the state or country is known']].concat(famShown().length?[['fam','Family, shared from the app']]:[]).forEach(function(x){
    var r=el('div','lhki'); r.appendChild(el('i',x[0])); r.appendChild(document.createTextNode(x[1])); p.appendChild(r); });
  p.appendChild(el('div','lhki','A number is how many people. Paler is longer ago.')); }
function showMap(){
  var msg=$id('lhmapmsg'); if(msg)msg.hidden=true;
  // re-measure now, not in 90 ms: show() draws (and may Fit) the pins straight after this, and a Fit against the size
  // Leaflet last saw (the phone turned, or the toolbar moved, while the map was hidden) zooms in on the wrong box
  sizeMap(); if(mapObj)mapObj.invalidateSize();
  ensureLeaflet(function(){
    if(view!=='map')return;
    if(msg&&!mapObj)msg.hidden=true;
    initMap(); mapOpen=true;
    setTimeout(function(){ if(!mapObj||view!=='map')return; sizeMap(); mapObj.invalidateSize(); plotPins(); },90); });
  if(msg&&!mapObj&&leafletState===1){ msg.hidden=false; msg.textContent='Loading the map…'; sizeMap(); } }

/* who is picked. The box under the map follows that person through every update, and stays when they drop off the list.
   here = the places of a dot with several people: the box then lists them, and a tap on a name picks that one. */
var sel=null, selGo=false, here=null;
function gk(p){ return p.ll[0].toFixed(3)+','+p.ll[1].toFixed(3); }
function people(rows){ var s={}; return rows.filter(function(r){ if(s[r.who])return false; s[r.who]=1; return true; }); }   // newest row of each; whoever talks now is first
function peopleAt(ks){ return people(shownRows.filter(function(r){ return r.pl&&ks[gk(r.pl)]; })); }
function pick(o,say){ here=null; sel=o; if(say)put($id('lhsay'),heardWho(o)+', '+panWhere(o)); panDraw(); }
function listHere(ks){ sel=null; here=ks; panDraw(); put($id('lhsay'),$id('lhpan').firstChild.textContent); }
function panDraw(){ if(view!=='map')return; renderPan(); goAt=pgAt=Date.now()-PAN_MS+350;   // his own tap changed the box: only what is left of that tap is held back
  if(sizeMap()&&mapObj)mapObj.invalidateSize(); plotPins(); showPan(); }
/* his tap was answered in the box, so the box has to be on the screen: above the tab bar, below the header */
function showPan(){ var p=$id('lhpan'), h=document.querySelector('.hdr'), hr=h&&h.getBoundingClientRect(); if(p.offsetParent===null)return;
  p.style.scrollMarginBottom=Math.round(window.innerHeight-roomEnd()+8)+'px'; p.style.scrollMarginTop=Math.round(hr&&hr.top<=0?Math.max(0,hr.bottom)+8:8)+'px';
  try{ p.scrollIntoView({block:'nearest',inline:'nearest'}); }catch(e){} }
function panWhere(o){ var t=o.now?'':heardWhen(o.ms); return (o.town?o.town+', on ':'On ')+o.ch+(o.now?' now':t?(/^\d/.test(t)?' at ':', ')+t:''); }
/* With nobody picked the box follows whoever talks. A button that has just come to mean another channel or another person does
   nothing for a moment: the tap was meant for the one before (goAt, pgAt; panTap) */
var PAN_MS=1200, goKey='', pgKey='', goAt=0, pgAt=0;
function panTap(o,at,f){ if(Date.now()-at>=PAN_MS)f(o); else toast('The box just changed. Check the name, then tap again.',3000); }
function renderPan(){ var p=$id('lhpan'), k=p.children, b=k[4].children, o=null, hr=[], q='', a, n=0, ae, x;
  if(here&&!(hr=peopleAt(here)).length)here=null;
  if(here); else if(sel){ o=findRow(sel,true); if(o)sel=o; else o=sel=Object.assign({},sel,{now:false}); } else o=shownRows[0]&&shownRows[0].now?shownRows[0]:null;
  p._o=o; p.classList.toggle('now',!!(o&&o.now)); p.classList.toggle('none',!o&&!here&&!mapMk.length); k[0].hidden=!o&&!here; k[3].hidden=!sel&&!here;
  x=o?o.net+':'+o.tg:''; if(x!==goKey){ goKey=x; goAt=Date.now(); } x=o?o.who:''; if(x!==pgKey){ pgKey=x; pgAt=Date.now(); }
  put(k[0],o?heardWho(o):here?hr.length+(hr.length===1?' person':' people')+(Object.keys(here).length===1?', '+townOf(hr[0].pl.place):' here'):'');
  put(k[1],o?panWhere(o):here?'Tap a name.':mapMk.length?'Tap a dot to see who it is.':'');   // no dots: the line above the map says why
  if(o)q=!o.pl?'No known place, so not on the map.':o.pl.via==='rep'?'The dot is the repeater they used: '+o.pl.place+'.':!o.pl.exact?'Only the '+(o.pl.via==='state'?'state':'country')+' is known, so the dot is not exact.':''; k[2].hidden=!q; put(k[2],q);
  a=o?heardActs(o):{}; if(sel&&sel.pl){ x={}; x[gk(sel.pl)]=1; n=peopleAt(x).length; }
  ae=document.activeElement; b[0].hidden=!a.go; b[1].hidden=!a.page; b[2].hidden=n<2; put(b[2],'All '+n+' here'); k[4].hidden=b[0].hidden&&b[1].hidden&&b[2].hidden;
  k[5].hidden=!here; heardList(k[5],hr);
  if(ae&&ae!==p&&p.contains(ae)&&ae.offsetParent===null)try{ p.focus({preventScroll:true}); }catch(e){} }
/* a tapped dot. One person: picked. People in several towns: closer, until the dot falls apart. Several people in one place: their names */
var ZOOM_MAX=13;
function openDot(m){ var ks={}, lls=[], pp=people(m._rows); m._rows.forEach(function(r){ var k=gk(r.pl); if(!ks[k]){ ks[k]=1; lls.push(r.pl.ll); } });
  if(pp.length<2){ pick(pp[0],true); return; }
  if(lls.length<2||mapObj.getZoom()>=ZOOM_MAX){ listHere(ks); return; }
  var z=mapObj.getZoom(), b=L.latLngBounds(lls); userMoved=true; mapObj._fitted=true;
  mapObj.fitBounds(b,Object.assign(fitPad(),{maxZoom:ZOOM_MAX,animate:false})); if(mapObj.getZoom()<=z)mapObj.setView(b.getCenter(),Math.min(ZOOM_MAX,z+2),{animate:false});
  plotPins(); put($id('lhsay'),'Zoomed in. Pick a dot.'); }

// board plotPins, drawn as on the 12-26 drawing: one blue for everyone, red with a ring for the talker, a ring on the picked
// one, names beside the dots. No feed text is ever parsed as HTML. A 15 s poll leaves the pins alone when nothing changed.
var plotSig='', popOpen=false;
function plotPins(fromPoll){
  if(!mapObj||!window.L||view!=='map')return;
  // the 2-minute clock in the signature lets pins fade with age on a quiet network, where nothing else changes
  var sig=mapObj.getZoom()+'|'+mapObj.getSize().x+'|'+Math.floor(srvNow()/120000)+'|'+(here?Object.keys(here).join():sel?sel.who+(sel.pl?gk(sel.pl):''):'')+'|'+emptyText(lastC)+'|'+shownRows.map(function(r){ return r.who+(r.pl?gk(r.pl):'')+(r.now?1:0); }).join(',');
  if(fromPoll===true&&!selGo&&(sig===plotSig||popOpen))return;
  plotSig=sig;
  // placed and grouped before the old pins come off: a row that trips placement leaves the last good map, not a blank one
  var base={}, who={};
  shownRows.forEach(function(r){ var p=r.pl; if(!p)return; who[r.who]=1;
    var k=gk(p); if(!base[k])base[k]={ll:p.ll,place:p.place,exact:p.exact,rows:[]};
    base[k].rows.push(r); });
  var ex=[], all=[]; Object.keys(base).forEach(function(k){ all.push(base[k].ll); if(base[k].exact)ex.push(base[k].ll); });
  fitLL=(ex.length?ex:all).concat(famFitLL());   // gps-beacon: Fit also frames family shared in the last 2 h
  if(selGo&&sel&&sel.pl){ selGo=false; mapObj._prog=true; userMoved=true; mapObj._fitted=true; mapObj.setView(sel.pl.ll,Math.max(mapObj.getZoom(),8),{animate:false}); mapObj._prog=false; plotPins(); return; }
  var groups=clusterGroups(Object.keys(base).map(function(k){ return base[k]; }));
  // above the map; its coming and going moves the map's top, so re-measure before the pins and the Fit
  var msg=$id('lhmapmsg'), n=Object.keys(who).length, et=emptyText(lastC)||(n?'':'Nobody on the list has a known place.');
  msg.hidden=!et||(!lastOk&&!lastErr); if(!msg.hidden)put(msg,et); if(sizeMap())mapObj.invalidateSize();
  // Removing a marker drops keyboard focus on the page: note where it was, so the rebuilt pin of the same place gets it back
  var ae=document.activeElement, focusPl=null;
  mapMk.forEach(function(m){ if(ae&&m._e===ae)focusPl=m._pl; mapObj.removeLayer(m); });
  mapMk=[];
  groups.forEach(function(grp){
    grp.rows.sort(function(a,b){ return (b.now-a.now)||((b.hi||0)-(a.hi||0)); });
    var pp=people(grp.rows), n=pp.length, live=pp[0].now, mine=here?null:grp.rows.filter(function(r){ return sel&&sel.pl&&r.who===sel.who&&gk(r.pl)===gk(sel.pl); })[0];
    var on=!!mine||!!here&&grp.rows.some(function(r){ return here[gk(r.pl)]; });
    if(mine)pp=[mine].concat(pp.filter(function(r){ return r.who!==mine.who; }));   // the picked one names the dot, as in the box
    var d=n>1?Math.round(26+Math.min(16,Math.sqrt(n-1)*6)):22, D=COARSE?Math.max(44,d):Math.max(28,d);
    // For a finger, what takes the tap is a 44 px circle centred on the dot; clusterGroups keeps separate pins 44 px apart (THRESH)
    var dot='<div class="mpin'+(live?' live':'')+(on?' on':'')+(grp.exact?'':' approx')+'" style="width:'+d+'px;height:'+d+'px;line-height:'+(d-6)+'px;opacity:'+(live||on?1:Math.max(.6,ageOpacity(rowAgeSec(pp[0])))).toFixed(2)+'">'+(n>1?n:'')+'</div>';
    var mk=L.marker([grp.ll[0],grp.ll[1]],{icon:L.divIcon({className:'lhhit',iconSize:[D,D],iconAnchor:[D/2,D/2],html:dot}),zIndexOffset:live?1000:on?900:0,keyboard:true});
    mk._pl=grp.place; mk._places=grp.places; mk._exact=grp.exact; mk._rows=grp.rows; mk._ll=grp.ll; mk._r=(live||on?d+14:d)/2; mk._sel=on; mk._live=live;
    mk._name=pp[0].who+(pp[0].now?', now':'')+(n>1?' +'+(n-1):'');
    var go=function(){ openDot(mk); };
    mk.on('click',go); mk.addTo(mapObj); mapMk.push(mk);
    var e=mk._e=mk.getElement(); if(!e)return;
    e.setAttribute('role','button'); e.setAttribute('aria-pressed',String(on)); e.setAttribute('aria-label',pp.slice(0,3).map(function(r){ return heardWho(r)+(r.now?', talking now':''); }).join(', ')+(n>3?' and '+(n-3)+' more':'')+', '+grp.place);
    e.addEventListener('keydown',function(ev){ if(ev.key==='Enter'||ev.key===' '){ ev.preventDefault(); ev.stopPropagation(); go(); } });
    if(focusPl&&(grp.place===focusPl||(grp.places||{})[focusPl])){ focusPl=null; try{ e.focus({preventScroll:true}); }catch(x){} } });
  if(mapMk.length&&!userMoved&&!mapObj._fitted)fitPins();
  lastCount=lastOk||n?n:null; renderKey();   // plain "Key" until there is data to count
  renderPan(); if(sizeMap())mapObj.invalidateSize();   // the dots know now who else is at the picked place
  plotFam();   // gps-beacon: the family's own layer, drawn after (and above) the stations
  placeNames();
}
/* Names beside the dots, as many as fit: the picked one, the talker, then the newest. A name never covers another name, a dot, a family pin
   or its name, or a button of the map; the picked one and the talker always get theirs. */
function placeNames(){ var pane=mapObj&&mapObj.getPane('lhnames'); if(!pane||view!=='map')return; pane.textContent='';
  var box=$id('lhmap').getBoundingClientRect(), W=box.width, H=box.height, full=[], n=0; function add(r){ if(r.width)full.push([r.left-box.left,r.top-box.top,r.right-box.left,r.bottom-box.top]); }
  [].forEach.call(document.querySelectorAll('#lhmap .leaflet-control'),function(c){ var r=c.getBoundingClientRect(); add(r); });
  famMk.forEach(function(m){ var t=m.getTooltip&&m.getTooltip(); [m.getElement(),t&&t.getElement&&t.getElement()].forEach(function(e){ if(e)add((e.querySelector('.fpin')||e).getBoundingClientRect()); }); });
  var pins=mapMk.map(function(m){ var p=mapObj.latLngToContainerPoint(L.latLng(m._ll[0],m._ll[1])); return {m:m,x:p.x,y:p.y,r:m._r,q:[p.x-m._r,p.y-m._r,p.x+m._r,p.y+m._r]}; }).filter(function(p){ return p.x>0&&p.y>0&&p.x<W&&p.y<H; });
  function hit(a,b){ return a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]; }
  pins.sort(function(a,b){ return (b.m._sel-a.m._sel)||(b.m._live-a.m._live)||((b.m._rows[0].hi||0)-(a.m._rows[0].hi||0)); }).forEach(function(p){ var must=p.m._sel||p.m._live; if(n>=14&&!must)return;
    var e=el('span','lhlb'+(must?' must':''),p.m._name); pane.appendChild(e); var w=e.offsetWidth, h=e.offsetHeight, g=p.r+4, d=Math.round(p.r*.75)+2;
    var at=[[p.x+g,p.y-h/2],[p.x-g-w,p.y-h/2],[p.x-w/2,p.y-g-h],[p.x-w/2,p.y+g],[p.x+d,p.y-d-h],[p.x+d,p.y+d],[p.x-d-w,p.y-d-h],[p.x-d-w,p.y+d]].map(function(c){ return [c[0],c[1],c[0]+w,c[1]+h]; }).filter(function(b){ return b[0]>=2&&b[1]>=2&&b[2]<=W-2&&b[3]<=H-2; });
    at.forEach(function(b){ b.n=0; full.concat(pins.filter(function(o){ return o!==p; }).map(function(o){ return o.q; })).forEach(function(f){ if(hit(b,f))b.n+=(Math.min(b[2],f[2])-Math.max(b[0],f[0]))*(Math.min(b[3],f[3])-Math.max(b[1],f[1])); }); });
    at.sort(function(a,b){ return a.n-b.n; });   // the first free place; for a name that must show, else the one that covers least
    var b=at[0]&&(must||!at[0].n)?at[0]:null;
    if(!b){ e.remove(); return; } full.push(b); n++;
    var z=mapObj.containerPointToLayerPoint([b[0],b[1]]); e.style.left=Math.round(z.x)+'px'; e.style.top=Math.round(z.y)+'px'; }); }

/* ---------- skeleton, events, lifecycle ---------- */
var CSS=[
'#lhfp{padding:12px;margin:0 0 10px;border:1px solid var(--bd);border-radius:14px}',
'.lhlh{font-size:15px;font-weight:700;color:var(--mut);margin:0 0 6px}',
'.lhsrc{display:flex;flex-wrap:wrap;gap:8px}',
'.lhsrc>button{flex:1 1 auto;min-width:44px;min-height:44px;padding:0 8px;border:1px solid var(--bd);border-radius:12px;background:var(--panel);color:var(--tx);font-weight:700;font-size:16px;line-height:1.15}',
'.lhsrc>button[aria-pressed="true"],.lhchip[aria-pressed="true"]{border-color:#2e6fb5;background:#2e6fb5;color:#fff}',
'#lhlive{margin:12px 0 0}#lhchips{display:flex;gap:8px;overflow-x:auto;padding:0 0 4px;-webkit-overflow-scrolling:touch}',
/* a finger swipes the strip; a mouse needs its scrollbar to reach the chips past the edge */
'@media (pointer:coarse){#lhchips{scrollbar-width:none}#lhchips::-webkit-scrollbar{display:none}}',
'.lhchip{flex:none;display:flex;flex-direction:column;justify-content:center;min-height:52px;max-width:220px;padding:6px 12px;border:1px solid var(--bd);border-radius:12px;background:var(--panel);text-align:left}',
'.lhchip b{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.lhchip span{font-size:14px;color:var(--mut);white-space:nowrap}.lhchip .on{color:var(--green)}.lhchip[aria-pressed="true"] span{color:#fff}',
'#lhqf{margin:12px 0 0}#lhq{width:100%;min-height:48px;padding:0 14px;border:1px solid var(--bd);border-radius:12px;background:var(--panel);color:var(--tx);font-size:17px;margin:0}',
'.lhfilt{display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;margin:0 0 8px;font-size:16px;overflow-wrap:anywhere}',
'.lhlink{min-height:44px;padding:0 6px;border:none;background:none;color:var(--sky);font-weight:700;text-decoration:underline}',
'#lhmore{width:100%;min-height:48px;margin:0 0 10px}#lhnote{margin:0 0 10px}',
/* its own stacking layer: Leaflet's panes (z-index 400-1000) then stay under the fixed tab bar (30) and the tour (60) */
'#lhmap{position:relative;z-index:0;isolation:isolate;height:300px;border:1px solid var(--bd);border-radius:14px;overflow:hidden;background:var(--panel)}',
'#lhmapmsg{margin:0 0 10px;padding:10px 14px}',
/* the box under the map: always there, so the map keeps its size while people come and go */
'#lhpan{position:relative;margin:10px 0 0;min-height:112px;padding:10px 14px;border:2px solid transparent;border-radius:14px;background:var(--panel);overflow-wrap:anywhere}#lhpan.now{border-color:var(--green)}#lhpan:focus{outline:none}',
'#lhpan.none{visibility:hidden}#lhhl{margin:8px 0 0;max-height:158px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}#lhhl .hr{margin:0 0 6px}#lhhl .hrb{min-height:48px;padding:4px 10px;background:var(--panel2)}#lhhl .w{font-size:17px}',
/* a phone held sideways: the box beside the map */
'@media (orientation:landscape) and (max-height:500px) and (min-width:560px){body:not(.desk) #hv-map:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,44%);gap:0 10px;align-items:start}#hv-map #lhmapmsg{grid-column:1/-1}body:not(.desk) #lhpan{margin:0;max-height:var(--lhh,180px);overflow-y:auto}body:not(.desk) #lhhl{max-height:none}body:not(.desk) #lhmap .lhkn{display:none}}',
'#lhpan h3{margin:0;padding-right:44px;font-size:18px;line-height:1.25}#lhpan p{margin:0;font-size:16px;line-height:1.3;color:var(--mut)}#lhpan p+p{font-size:15px}',
'#lhpan .lhx{position:absolute;right:2px;top:2px;width:44px;height:44px;border:0;background:none;color:var(--mut);font-size:24px;line-height:1}',
'#lhpan .lhact{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}#lhpan .lhact button{flex:1 1 auto;min-height:44px;padding:0 12px;border:1px solid var(--bd2);border-radius:12px;background:var(--panel2);color:var(--tx);font-weight:700;font-size:16px}#lhpan .lhact .go{border-color:#2e6fb5;background:#2e6fb5;color:#fff}',
/* a family popup has the map to itself: Style, Fit, the key and the tile credit sit above popups (Leaflet's control layer) */
'#lhmap.lhpopopen .lhctl,#lhmap.lhpopopen .leaflet-control-attribution{visibility:hidden}',
/* leaflet.css is added to <head> after this block, so anything that must beat it is prefixed with #lhmap */
'#lhmap.leaflet-container{background:#d9dfe3;font:15px/1.4 var(--sans)}#lhmap.lhdark{background:#1b1f24}',
'#lhmap .leaflet-control-zoom a{width:44px;height:44px;line-height:44px;font-size:22px;background:var(--panel2);color:var(--tx);border-color:var(--bd)}',
'#lhmap .leaflet-bar{border:1px solid var(--bd)}',
'#lhmap .leaflet-control-attribution{background:rgba(11,22,34,.8);color:var(--mut);font-size:11px}#lhmap .leaflet-control-attribution a{color:var(--sky)}',
'#lhmap .lhctl{display:flex;gap:6px}',
'#lhmap .lhmbtn{min-width:52px;min-height:44px;padding:0 10px;border:1px solid var(--bd);border-radius:10px;background:rgba(19,36,58,.94);color:var(--tx);font:700 15px var(--sans)}',
'#lhmap .lhkeyb{min-height:44px;padding:0 10px;border:1px solid var(--bd);border-radius:10px;background:rgba(19,36,58,.94);color:var(--tx);font:700 15px var(--sans)}',
/* the open key: a column, the button staying on the map's edge; --lhh is the map's height (sizeMap), less the button, its margins and the gaps */
'#lhmap #lhkey{flex-direction:column-reverse;align-items:flex-start}#lhmap #lhkey .lhkrows{margin-bottom:20px;max-width:min(260px,calc(100vw - 72px));max-height:calc(var(--lhh,360px) - 90px);overflow-y:auto;background:rgba(11,22,34,.94);border:1px solid var(--bd);border-radius:10px;padding:6px 0}',
'#lhmap #lhkey .lhki{color:var(--tx);font-size:14px;padding:3px 10px}#lhmap #lhkey .lhki:last-child{color:var(--mut)}',
'@media (max-width:379px){#lhmap .lhkn{display:none}}',
'#lhmap .lhki i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:8px;vertical-align:-1px;background:#2a6fbe}#lhmap .lhki i.now{background:#c92a2e;box-shadow:0 0 0 2px #fff,0 0 0 4px #c92a2e}#lhmap .lhki i.ap{background:none;border:2px dashed #fff}',
/* round: the tap area is the 44 px circle, which is what clusterGroups keeps apart (a square's corners would overlap) */
'#lhmap .lhhit{display:flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer}#lhmap .lhhit:focus-visible{outline:3px solid #0b1622;outline-offset:-2px}#lhmap.lhdark .lhhit:focus-visible{outline-color:#fff}',
'#lhmap .mpin{flex:none;border-radius:50%;text-align:center;font:800 14px var(--sans);color:#fff;background:#2a6fbe;border:3px solid #0b1622;box-sizing:border-box}#lhmap.lhdark .mpin{border-color:#fff}',
'#lhmap .mpin.approx{border-style:dashed}#lhmap .mpin.on{box-shadow:0 0 0 4px #fff,0 0 0 7px #0b1622}#lhmap.lhdark .mpin.on{box-shadow:0 0 0 4px #0b1622,0 0 0 7px #fff}',
'#lhmap .mpin.live{background:#c92a2e;box-shadow:0 0 0 4px #fff,0 0 0 7px #c92a2e}#lhmap .mpin.live.on{box-shadow:0 0 0 3px #fff,0 0 0 6px #c92a2e,0 0 0 9px #0b1622}#lhmap.lhdark .mpin.live{box-shadow:0 0 0 4px #0b1622,0 0 0 7px #ff6b70}#lhmap.lhdark .mpin.live.on{box-shadow:0 0 0 3px #0b1622,0 0 0 6px #ff6b70,0 0 0 9px #fff}',
'#lhmap .lhlb{position:absolute;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 3px;font:800 15px/20px var(--sans);color:#000;text-shadow:0 0 2px #fff,0 0 2px #fff,0 0 3px #fff,0 0 4px #fff,1px 1px 1px #fff,-1px -1px 1px #fff,1px -1px 1px #fff,-1px 1px 1px #fff}#lhmap .lhlb.must{z-index:1}',
'#lhmap.lhdark .lhlb{color:#fff;text-shadow:0 0 2px #000,0 0 2px #000,0 0 3px #000,0 0 4px #000,1px 1px 1px #000,-1px -1px 1px #000,1px -1px 1px #000,-1px 1px 1px #000}',
'#lhmap .leaflet-tooltip.mpin-label{background:rgba(11,22,34,.9);border:1px solid var(--bd);color:var(--tx);font:700 14px var(--sans);padding:2px 6px;border-radius:6px;box-shadow:none}#lhmap .leaflet-tooltip.mpin-label::before{display:none}',
'#lhmap .lhpop .leaflet-popup-content-wrapper,#lhmap .lhpop .leaflet-popup-tip{background:var(--panel);color:var(--tx);border:1px solid var(--bd2)}',
'#lhmap .lhpop .leaflet-popup-content{margin:12px 14px;font:15px/1.4 var(--sans)}',
'#lhmap .lhpop a.leaflet-popup-close-button{width:44px;height:44px;font:26px/44px var(--sans);color:var(--mut)}',
'#lhmap .lhph{font-weight:800;font-size:16px;padding-right:30px}#lhmap .lhpm{color:var(--mut);font-size:14px;margin-bottom:4px}',
'#lhmap .lhpr{border-top:1px solid var(--bd);padding:8px 0 6px}#lhmap .lhpn{font-weight:700}#lhmap .lhpt{color:var(--mut);font-size:14px}',
/* gps-beacon 2026-11-14: family pins (the app's shared GPS) are a rounded square with an initial, so they never read as a
   station dot; a heading arrow shows only while moving */
'#lhmap .fpin{position:relative;flex:none;width:30px;height:30px;line-height:26px;border-radius:9px;text-align:center;font:800 14px var(--sans);color:#08131f;background:#38bdf8;border:2px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.4),0 0 10px #38bdf8;box-sizing:border-box}',
'#lhmap .fpin.old{background:rgba(56,189,248,.35);color:var(--tx);box-shadow:none}',
'#lhmap .fpin .fhd{position:absolute;left:50%;top:-11px;width:0;height:0;margin-left:-6px;border:6px solid transparent;border-bottom:9px solid #fff;border-top:0;transform-origin:6px 26px}',
'#lhmap .lhki i.fam{border-radius:3px;background:#38bdf8}'
].join('\n');
function build(){
  var host=$id('hv-net'); if(!host||$id('lhsrc'))return;
  var st=document.createElement('style'); st.id='lhcss'; st.textContent=CSS; document.head.appendChild(st);
  host.textContent='';
  function add(p,e,id){ if(id)e.id=id; p.appendChild(e); return e; }
  // the filter, opened by the button beside the heading
  var fp=add(host,el('div'),'lhfp'); fp.hidden=true;
  add(fp,el('div','lhlh','Show who was heard on'),'lhsrch');
  var s=add(fp,el('div','lhsrc'),'lhsrc'); s.setAttribute('role','group'); s.setAttribute('aria-labelledby','lhsrch');
  SRCS.forEach(function(x){ var b=btn(null,x[1]); b.dataset.src=x[0]; if(x[0]==='bm')b.setAttribute('aria-label','BM (BrandMeister)'); if(x[0]==='link')b.setAttribute('aria-label','Links (YSF, EchoLink and AllStar)'); s.appendChild(b); });
  var live=add(fp,el('div'),'lhlive'); live.appendChild(el('div','lhlh','Talkgroups, last 60 minutes'));
  var ch=add(live,el('div'),'lhchips'); ch.setAttribute('role','group'); ch.setAttribute('aria-label','Talkgroups heard in the last 60 minutes');
  // in a form, so the keyboard's Search key closes the keyboard (and brings the tab bar back) on iOS
  var qf=add(fp,el('form'),'lhqf'); qf.setAttribute('role','search'); qf.action='#';
  var q=add(qf,el('input'),'lhq'); q.type='search'; q.placeholder='Search calls, names, places'; q.setAttribute('aria-label','Search the calls');
  q.autocomplete='off'; q.setAttribute('autocapitalize','off'); q.setAttribute('enterkeyhint','search'); q.spellcheck=false;
  qf.addEventListener('submit',function(e){ e.preventDefault(); q.blur(); });
  add(host,el('p','hnote'),'lhstat').setAttribute('role','status');
  var f=add(host,el('div','lhfilt'),'lhfilt'); f.hidden=true; f.appendChild(el('span')); f.appendChild(btn('lhlink','Show all','clear'));
  var lh=add(host,el('div'),'hv-lh'); lh.hidden=true;
  var list=add(lh,el('ul','hrl'),'lhlist'); list.setAttribute('role','list'); list.setAttribute('aria-label','Calls heard, newest first');
  add(lh,el('div','empty'),'lhempty').hidden=true; add(lh,btn('b',null,'more'),'lhmore').hidden=true; add(lh,el('p','note'),'lhnote');
  var mp=add(host,el('div'),'hv-map'); mp.hidden=true;
  add(mp,el('div','empty'),'lhmapmsg').hidden=true;   // above the map
  var mapd=add(mp,el('div'),'lhmap'); mapd.setAttribute('role','region'); mapd.setAttribute('aria-label','Map of stations heard');
  var pn=add(mp,el('div'),'lhpan'); pn.tabIndex=-1; pn.setAttribute('role','group'); pn.setAttribute('aria-label','Picked on the map');
  pn.appendChild(el('h3')); pn.appendChild(el('p')); pn.appendChild(el('p')); var x=btn('lhx','×','unpick'); x.setAttribute('aria-label','Close'); pn.appendChild(x);
  var act=el('div','lhact'); act.appendChild(btn('go','Go to channel','go')); act.appendChild(btn('go','Page','page')); act.appendChild(btn(null,'','here')); pn.appendChild(act);
  var hl=el('ul','hrl'); hl.id='lhhl'; hl.hidden=true; hl.setAttribute('role','list'); hl.setAttribute('aria-label','People at this dot'); pn.appendChild(hl);
  // the rows are the list's own (heardList); here a tap picks that person instead of opening the sheet
  hl.addEventListener('click',function(e){ var b=e.target.closest('.hrb'); e.stopPropagation(); if(b&&b._o){ pick(b._o,true); pn.focus({preventScroll:true}); } },true);
  add(mp,el('div','sr'),'lhsay').setAttribute('role','status');   // says who was just picked, and nothing on a poll
  s.addEventListener('click',function(e){ var b=e.target.closest('button'); if(!b||!b.dataset.src)return;
    src=b.dataset.src; lim=PAGE_ROWS; try{ localStorage.setItem('hd2_hsrc',src); }catch(e2){}
    // a talkgroup picked on one network that the next one hasn't heard would leave an empty list with nothing pressed
    if(tgFilter&&!lastC.all.some(function(r){ return r.ck===tgFilter&&inSrc(r); })){ tgFilter=null; tgName=''; }
    if(mapObj){ mapObj._fitted=false; userMoved=false; } safeRender(); });
  q.addEventListener('input',function(){ query=q.value||''; lim=PAGE_ROWS; if(view)safeRender(); });
  host.addEventListener('click',function(e){ var b=e.target.closest('button[data-act]'); if(!b||!host.contains(b))return;
    var a=b.dataset.act, o=$id('lhpan')._o;
    if(a==='tg'){ var off=(tgFilter===b.dataset.tg); tgFilter=off?null:b.dataset.tg; tgName=off?'':(b.dataset.tgn||''); lim=PAGE_ROWS; safeRender(); }
    else if(a==='clear'){ tgFilter=null; tgName=''; query=''; q.value=''; src='all'; try{ localStorage.removeItem('hd2_hsrc'); }catch(e2){} safeRender(); var h=$id('h-heard'); if(h)h.focus({preventScroll:true}); }
    else if(a==='more'){ var n=lim; lim+=PAGE_ROWS; safeRender(); var li=$id('lhlist').children[n]; if(li)li.firstChild.focus({preventScroll:true}); }
    else if(a==='unpick'){ sel=here=null; put($id('lhsay'),''); safeRender(); pn.focus({preventScroll:true}); }
    else if(a==='here'){ if(sel&&sel.pl){ var ks={}; ks[gk(sel.pl)]=1; listHere(ks); pn.focus({preventScroll:true}); } }
    else if(o&&a==='go')panTap(o,goAt,heardGo); else if(o&&a==='page')panTap(o,pgAt,heardPage); });
  // re-plot only when the width changed; iOS resizes the height whenever its toolbar slides away
  window.addEventListener('resize',function(){ if(view==='map'&&mapObj){ var w=mapObj.getSize().x; sizeMap(); mapObj.invalidateSize(); if(mapObj.getSize().x!==w){ plotPins(); if(sel||here)showPan(); } } });
  // any touch, key or scroll counts as someone looking (the idle pause) and holds a poll redraw for HOLD_MS. Scroll is
  // caught on the way down, so a swipe along the talkgroup strip (an element, not the page) counts too.
  // pointercancel: a press-and-hold or a pan that scrolled nothing ends there, never in pointerup, and should still wake
  ['pointerdown','pointerup','pointercancel','keydown','wheel','scroll'].forEach(function(t){ document.addEventListener(t,noteTouch,{capture:true,passive:true}); });
  // back online while a retry is waiting out its back-off: try now
  window.addEventListener('online',function(){ if(view&&!inFlight&&lastErr&&lastErr!=='signin')schedule(0); });
}
/* ---------- gps-beacon 2026-11-14: family pins ----------
   index.html asks gw for {"cmd":"fampos"} while the Map is on screen (every 30 s) and hands the answer to
   LH.setFamily(people, nameOf). Each person is one pin at their app position: name, age, speed and heading in the popup.
   Older than 2 h fades, older than 12 h is not drawn. Ages are on the server's clock (srvNow): gw and dmrfeed share one
   box. Nothing here is fetched or stored: it draws what it is given, and every string reaches the DOM as text. */
var FAM_FADE_S=7200, FAM_HIDE_S=43200, famPeople=[], famMk=[], famName=null;
var FAM_DIRS=['north','northeast','east','southeast','south','southwest','west','northwest'];
function famClean(p){ if(!p||typeof p!=='object')return null;
  var lat=Number(p.lat), lon=Number(p.lon), ts=Number(p.ts);
  if(!isFinite(lat)||!isFinite(lon)||!isFinite(ts)||Math.abs(lat)>90||Math.abs(lon)>180||(lat===0&&lon===0))return null;
  var call=String(p.call||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8), who=String(p.who||'').replace(/[^A-Za-z0-9_]/g,'').slice(0,16);
  var spd=(p.spd==null||!isFinite(Number(p.spd)))?null:Math.max(0,Number(p.spd));
  var hdg=(p.hdg==null||!isFinite(Number(p.hdg)))?null:((Math.round(Number(p.hdg))%360)+360)%360;
  var acc=(p.acc==null||!isFinite(Number(p.acc)))?null:Math.round(Number(p.acc));
  if(!call&&!who)return null;
  return {who:who,call:call||who.toUpperCase(),lat:lat,lon:lon,ts:ts,spd:spd,hdg:hdg,acc:acc}; }
function famAgeS(p){ return Math.max(0,srvNow()/1000-p.ts); }
function famShown(){ return famPeople.filter(function(p){ return famAgeS(p)<=FAM_HIDE_S; }); }
function famFitLL(){ return famShown().filter(function(p){ return famAgeS(p)<=FAM_FADE_S; }).map(function(p){ return [p.lat,p.lon]; }); }
function famLabel(p){ var n=''; try{ n=famName?String(famName(p.call)||''):''; }catch(e){} return (n&&n!==p.call)?n:p.call; }
function famAgeTxt(s){ if(s<90)return 'just now'; if(s<3600)return Math.round(s/60)+' min ago'; var h=Math.floor(s/3600), m=Math.round((s%3600)/60);
  return h+' h'+(m&&h<6?' '+m+' min':'')+' ago'; }
function famMoveTxt(p){ var mph=p.spd==null?null:p.spd*0.6214;
  if(mph==null)return 'Speed not known';
  if(mph<2)return 'Not moving';
  return 'Moving '+Math.round(mph)+' mph'+(p.hdg==null?'':', heading '+FAM_DIRS[Math.floor(((p.hdg+22.5)%360)/45)]); }
function famPopup(p){ var d=el('div');
  var h=el('div','lhph',famLabel(p)); d.appendChild(h);
  d.appendChild(el('div','lhpm',p.call+' · shared from the HoldenRadio app'));
  var a=famAgeS(p), r=el('div','lhpr');
  r.appendChild(el('div','lhpn','Shared '+famAgeTxt(a)));
  r.appendChild(el('div','lhpt',famMoveTxt(p)+(p.acc!=null?' · within '+p.acc+' m':'')));
  if(a>FAM_FADE_S)r.appendChild(el('div','lhpt','More than 2 hours old: they have probably moved on.'));
  d.appendChild(r); return d; }
function plotFam(){
  if(!mapObj||!window.L||view!=='map')return;
  if(famMk.some(function(m){ return m.isPopupOpen&&m.isPopupOpen(); }))return;   // never blink an open family popup shut
  famMk.forEach(function(m){ mapObj.removeLayer(m); }); famMk=[];
  famShown().forEach(function(p){
    var a=famAgeS(p), old=a>FAM_FADE_S, nm=famLabel(p), D=COARSE?44:34;
    var w=document.createElement('div'); w.className='fpin'+(old?' old':''); w.textContent=(nm.charAt(0)||'?').toUpperCase();
    if(!old&&p.hdg!=null&&p.spd!=null&&p.spd>=3){ var ar=document.createElement('i'); ar.className='fhd'; ar.style.transform='rotate('+p.hdg+'deg)'; w.appendChild(ar); }
    var icon=L.divIcon({className:'lhhit',iconSize:[D,D],iconAnchor:[D/2,D/2],html:w.outerHTML});
    var mk=L.marker([p.lat,p.lon],{icon:icon,zIndexOffset:2000,keyboard:true,title:nm+', shared '+famAgeTxt(a),opacity:old?0.7:1});
    mk.bindPopup(function(){ return famPopup(p); },{maxWidth:Math.max(160,Math.min(280,mapObj.getSize().x-52)),className:'lhpop',autoPanPaddingTopLeft:[10,10],autoPanPaddingBottomRight:[10,10]});
    var tt=document.createElement('span'); tt.textContent=nm;
    mk.bindTooltip(tt.innerHTML,{permanent:true,direction:'top',offset:[0,-(D/2)+2],className:'mpin-label'});
    mk.addTo(mapObj); famMk.push(mk); });
  renderKeyFam(); }
var famKeyHad=false;
function renderKeyFam(){ var has=famShown().length>0; if(has!==famKeyHad){ famKeyHad=has; renderKey(); } }
function setFamily(people,nameOf){
  if(typeof nameOf==='function')famName=nameOf;
  famPeople=(Array.isArray(people)?people:[]).slice(0,24).map(famClean).filter(Boolean);
  try{ plotFam(); placeNames(); }catch(e){ try{ console.error('lastheard family',e); }catch(e2){} } }
/* index.html calls show() on every chrome repaint. false = the drawing failed, and index.html lists its own calls instead */
function show(v){
  build();
  var changed=(view!==v); view=v;
  $id('hv-lh').hidden=(v!=='list'); $id('hv-map').hidden=(v!=='map');
  // opening a view is someone looking at it; the tap that opened it doesn't hold the first redraw (holdAt)
  if(changed){ lastTouch=Date.now(); holdAt=0; paused=false; waking=wakeDraw=false; if(wakeT){ clearTimeout(wakeT); wakeT=null; } }
  if(denied&&changed){ denied=false; fails=0; n401=0; lastErr=null; }        // they may have been added since: ask again
  if(lastErr==='signin'){ lastErr=null; schedule(0); }                       // signed in since
  // the map is only (re)opened when this view just came on screen, or when Leaflet failed to load and a few seconds have
  // passed (it is retried rather than left blank). A repaint can also have shown or hidden a banner above the map
  // ("Reconnecting…"), so the map is re-measured every time.
  if(v!=='map')mapOpen=false;
  else if(changed||(!mapObj&&leafletState===0&&!leafT&&Date.now()-leafletFailAt>10000))showMap();
  else if(mapObj&&sizeMap())mapObj.invalidateSize();
  if(paused)return true;
  if(changed||renderErr)safeRender(); else renderSoon();   // a repaint is held like a poll redraw
  // schedule, never poll() here: a timer already pending is replaced, not left running beside a new chain
  if((changed||!pollT)&&!inFlight)schedule(lastOk?Math.max(0,POLL_MS-(Date.now()-lastOk)):0);
  return !renderErr;
}
function hide(){ view=null; mapOpen=false; waking=wakeDraw=false; if(pollT){ clearTimeout(pollT); pollT=null; } if(renderT){ clearTimeout(renderT); renderT=null; } if(wakeT){ clearTimeout(wakeT); wakeT=null; } }
// index.html calls this when a talker comes or goes, so the list doesn't wait for the next 15 s poll
function refresh(){ if(view)renderSoon(); }
function filter(){ if(!view)return; fpOpen=!fpOpen; safeRender(); }
// "Show on map" from the list: that person, picked and in the middle
function pickOn(o){ selGo=true; fpOpen=false; renderFilter(lastC); pick(findRow(o)||o,true); $id('lhpan').focus({preventScroll:true}); }
// another account, or nobody, is signed in now: nothing of the one before stays, on the screen or in memory
function reset(){ gen++; feeds={hs:null,net:null,bm:null,tgif:null}; badFeeds={}; lastC={all:[],hidden:0}; shownRows=[]; rowIds=[]; numOf={}; sel=here=null; selGo=false; tgFilter=null; tgName=''; query=''; famPeople=[];
  inFlight=waking=wakeDraw=denied=false; lastOk=fails=n401=0; lastErr=null; plotSig=''; fitLL=[]; lastCount=null; if(!$id('lhlist'))return;
  $id('lhq').value=''; put($id('lhsay'),''); $id('lhchips').textContent=''; $id('lhchips').dataset.sig=''; heardList($id('lhlist'),[]);
  if(mapObj){ mapObj.closePopup&&mapObj.closePopup(); mapMk.concat(famMk).forEach(function(m){ mapObj.removeLayer(m); }); mapObj.getPane('lhnames').textContent=''; } mapMk=[]; famMk=[]; renderPan();
  if(view){ safeRender(); schedule(0); } }
window.LH={reset:reset,show:show,hide:hide,refresh:refresh,filter:filter,pick:pickOn,setFamily:setFamily};
if(typeof module!=='undefined'&&module.exports)module.exports={famClean:famClean,famAgeTxt:famAgeTxt,famMoveTxt:famMoveTxt,FAM_FADE_S:FAM_FADE_S,FAM_HIDE_S:FAM_HIDE_S};   // gps-beacon: node tests only
})();
