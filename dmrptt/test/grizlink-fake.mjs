// A fake asl-hub (contract 12-25-2026) for the tests of dmrptt/grizlink.js. In memory only: it links nothing and has no network.
// node 0 = tonight's hub on the app's node (no node, you or by in its answers); 697846 = the hub on a node of its own (hub/API.md): what the app is tuned to counts for nothing.
// keep = the hub that can hold a link until somebody unlinks (12-26, long-links): `hours` in every status, hours 0, ends null with links on it, and drop(n) = the far side let go: it comes back after backS.
// Like the real one it never shortens the time when a node is added.
export const G = 551583, C = 27584, HUB = 'https://kj7dts-server.tail34c6a5.ts.net/aslhub';
export class FakeHub {
  constructor(now) { this.now = now; this.links = []; this.ends = null; this.job = null; this.last = null; this.ready = true; this.why = ''; this.good = new Set(['tok-1']); this.person = true;
    this.refuse = {}; this.lose = null; this.down = false; this.stuck = false; this.log = []; this.checkS = 3; this.linkS = 5; this.seen = {}; this.tuned = 0; this.node = 0; this.you = 'KJ7DTS'; this.keep = false; this.backS = 120; }      // tuned = the node the app is on: a link on the same node 697840, but the app's own
  s() { return Math.floor(this.now() / 1000); }
  put(...nodes) { for (const n of nodes) this.links.push({ node: n, state: 'up', since: Math.max(this.s() - 60, this.last ? this.last.at + 1 : 0), by: this.you });      // linked again is newer than the last end, as at the real hub
    if (!this.ends && !this.keep) this.ends = this.s() + 4 * 3600; return this; }      // the new hub: until somebody unlinks, unless a test sets ends
  drop(n) { const l = this.links.find(l => l.node === n); l.state = 'connecting'; l.since = this.s(); l.back = l.since + this.backS; }
  step() {      // time passes: the job goes on, the time limit ends
    const j = this.job, t = this.s();
    for (const l of this.links) if ('back' in l && t >= l.back + 15) { delete l.back; delete l.now; l.state = 'up'; l.since = t; } else if ('back' in l && t >= l.back) l.now = 1;
    if (j && j.state === 'checking' && t - j.at >= this.checkS) {
      const away = !this.node && this.tuned && !j.nodes.includes(this.tuned) && !this.links.some(l => l.node === this.tuned) && !j.leave;
      const no = away ? 'tuned' : this.refuse[j.nodes.join()] || this.refuse.all; if (away) j.tuned = this.tuned; else if (j.leave && !(no && !(no === 'unknown' && j.force))) this.tuned = 0;
      if (no && no !== 'noanswer' && !(no === 'unknown' && j.force)) { j.state = 'refused'; j.code = no; } else j.state = 'linking'; }
    if (j && j.state === 'linking') {
      for (const n of j.nodes) if (!this.links.some(l => l.node === n)) this.links.push({ node: n, state: 'connecting', since: t, by: j.by });
      if (t - j.at >= this.checkS + this.linkS) {
        if (this.refuse.all === 'noanswer') { this.links = this.links.filter(l => !j.nodes.includes(l.node)); j.state = 'refused'; j.code = 'noanswer'; }
        else { for (const l of this.links) l.state = 'up'; j.state = 'done'; this.ends = !j.hours || (this.keep && !this.ends && this.links.length > j.nodes.length) ? null : Math.max(this.ends || 0, t + j.hours * 3600); } } }
    if (this.ends && t >= this.ends) { this.last = { code: 'time', nodes: this.links.map(l => l.node), at: t, by: null }; this.links = []; this.ends = null; }
    if (!this.links.length && !(j && j.state !== 'done' && j.state !== 'refused')) this.ends = null; }
  status() { const d = this.full(); if (this.node) return d; delete d.node; delete d.you; for (const x of [...d.links, d.job, d.last]) if (x) delete x.by; return d; }
  full() { this.step(); const j = this.job; return { v: 1, node: this.node, you: this.you, now: this.s(), ready: this.ready, why: this.why, links: this.links.map(({ now, ...l }) => now ? { ...l, back: 0 } : l), ends: this.ends, ...(this.keep ? { hours: [1, 4, 12, 0] } : {}),
    job: j && { rid: j.rid, state: j.state, code: j.code, nodes: j.nodes, at: j.at, by: j.by || null, ...(j.tuned ? { tuned: j.tuned } : {}) }, last: this.last && { ...this.last } }; }
  // -> {code, body} or null = no answer reaches the app
  handle(method, path, headers, text) {
    const auth = headers.Authorization || headers.authorization || '';
    this.log.push({ at: this.now(), method, path, auth, text: text || '' });
    if (this.down) return null;
    const post = method === 'POST', lose = post && this.lose; if (post) this.lose = null;
    if (lose === 'before') return null;
    const r = this.answer(method, path, auth, text); return lose === 'after' ? null : lose === '500' ? { code: 500, body: {} } : r; }
  answer(method, path, auth, text) {
    this.step();
    if (!this.good.has(auth.replace(/^Bearer /, ''))) return { code: 401, body: {} };
    if (!this.person) return { code: 403, body: {} };
    if (method === 'GET' && path === '/status') return { code: 200, body: this.status() };
    let b; try { b = JSON.parse(text); } catch { return { code: 400, body: {} }; }
    const keys = Object.keys(b).sort().join(), run = this.job && ['checking', 'linking'].includes(this.job.state), hrs = h => [1, 4, 12, ...(this.keep ? [0] : [])].includes(h);
    if (path === '/link') {
      if (!['force,hours,nodes,rid', 'force,hours,leave,nodes,rid'].includes(keys) || ('leave' in b && (this.node || b.leave !== true)) || !/^[a-z0-9-]{8,40}$/.test(b.rid) || !Array.isArray(b.nodes) || !b.nodes.length || b.nodes.length > 4 || !b.nodes.every(Number.isInteger) || !hrs(b.hours) || typeof b.force !== 'boolean') return { code: 400, body: {} };
      if (this.seen[b.rid]) return { code: 202, body: this.status() };
      if (run) return { code: 409, body: {} };
      this.seen[b.rid] = 1; this.job = { rid: b.rid, state: 'checking', code: '', nodes: b.nodes, at: this.s(), hours: b.hours, force: b.force, leave: !!b.leave, by: this.you }; return { code: 202, body: this.status() }; }
    if (path === '/unlink') {
      if (keys !== 'nodes' && !(keys === 'all' && b.all === true)) return { code: 400, body: {} };
      if (run) { this.job.state = 'refused'; this.job.code = ''; }
      if (!this.stuck) { const gone = this.links.filter(l => b.all || b.nodes.includes(l.node)).map(l => l.node); this.links = this.links.filter(l => !gone.includes(l.node)); if (gone.length) this.last = { code: 'user', nodes: gone, at: this.s(), by: this.you }; }
      return { code: 200, body: this.status() }; }
    if (path === '/extend') { if (keys !== 'hours' || !hrs(b.hours)) return { code: 400, body: {} }; if (!this.links.length) return { code: 409, body: {} }; this.ends = b.hours ? this.s() + b.hours * 3600 : null; return { code: 200, body: this.status() }; }
    return { code: 404, body: {} }; }
  posts(path) { return this.log.filter(x => x.method === 'POST' && (!path || x.path === path)); }
}
