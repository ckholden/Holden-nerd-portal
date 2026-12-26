// A fake asl-hub (contract 12-25-2026) for the tests of dmrptt/grizlink.js. In memory only: it links nothing and has no network.
// Like the real one it never shortens the time when a node is added.
export const G = 551583, C = 27584, HUB = 'https://kj7dts-server.tail34c6a5.ts.net/aslhub';
export class FakeHub {
  constructor(now) { this.now = now; this.links = []; this.ends = null; this.job = null; this.last = null; this.ready = true; this.why = ''; this.good = new Set(['tok-1']); this.person = true;
    this.refuse = {}; this.lose = null; this.down = false; this.stuck = false; this.log = []; this.checkS = 3; this.linkS = 5; this.seen = {}; this.tuned = 0; }      // tuned = the node the app is on: a link on the same node 697840, but the app's own
  s() { return Math.floor(this.now() / 1000); }
  put(...nodes) { for (const n of nodes) this.links.push({ node: n, state: 'up', since: this.s() - 60 }); if (!this.ends) this.ends = this.s() + 4 * 3600; return this; }
  step() {      // time passes: the job goes on, the time limit ends
    const j = this.job, t = this.s();
    if (j && j.state === 'checking' && t - j.at >= this.checkS) {
      const away = this.tuned && !j.nodes.includes(this.tuned) && !this.links.some(l => l.node === this.tuned) && !j.leave;
      const no = away ? 'tuned' : this.refuse[j.nodes.join()] || this.refuse.all; if (away) j.tuned = this.tuned; else if (j.leave && !(no && !(no === 'unknown' && j.force))) this.tuned = 0;
      if (no && no !== 'noanswer' && !(no === 'unknown' && j.force)) { j.state = 'refused'; j.code = no; } else j.state = 'linking'; }
    if (j && j.state === 'linking') {
      for (const n of j.nodes) if (!this.links.some(l => l.node === n)) this.links.push({ node: n, state: 'connecting', since: t });
      if (t - j.at >= this.checkS + this.linkS) {
        if (this.refuse.all === 'noanswer') { this.links = this.links.filter(l => !j.nodes.includes(l.node)); j.state = 'refused'; j.code = 'noanswer'; }
        else { for (const l of this.links) l.state = 'up'; j.state = 'done'; this.ends = Math.max(this.ends || 0, t + j.hours * 3600); } } }
    if (this.ends && t >= this.ends) { this.last = { code: 'time', nodes: this.links.map(l => l.node), at: t }; this.links = []; this.ends = null; }
    if (!this.links.length && !(j && j.state !== 'done' && j.state !== 'refused')) this.ends = null; }
  status() { this.step(); const j = this.job; return { v: 1, now: this.s(), ready: this.ready, why: this.why, links: this.links.map(l => ({ ...l })), ends: this.ends,
    job: j && { rid: j.rid, state: j.state, code: j.code, nodes: j.nodes, at: j.at, ...(j.tuned ? { tuned: j.tuned } : {}) }, last: this.last }; }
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
    const keys = Object.keys(b).sort().join(), run = this.job && ['checking', 'linking'].includes(this.job.state), hrs = h => [1, 4, 12].includes(h);
    if (path === '/link') {
      if (!['force,hours,nodes,rid', 'force,hours,leave,nodes,rid'].includes(keys) || ('leave' in b && b.leave !== true) || !/^[a-z0-9-]{8,40}$/.test(b.rid) || !Array.isArray(b.nodes) || !b.nodes.length || b.nodes.length > 4 || !b.nodes.every(Number.isInteger) || !hrs(b.hours) || typeof b.force !== 'boolean') return { code: 400, body: {} };
      if (this.seen[b.rid]) return { code: 202, body: this.status() };
      if (run) return { code: 409, body: {} };
      this.seen[b.rid] = 1; this.job = { rid: b.rid, state: 'checking', code: '', nodes: b.nodes, at: this.s(), hours: b.hours, force: b.force, leave: !!b.leave }; return { code: 202, body: this.status() }; }
    if (path === '/unlink') {
      if (keys !== 'nodes' && !(keys === 'all' && b.all === true)) return { code: 400, body: {} };
      if (run) { this.job.state = 'refused'; this.job.code = ''; }
      if (!this.stuck) { const gone = this.links.filter(l => b.all || b.nodes.includes(l.node)).map(l => l.node); this.links = this.links.filter(l => !gone.includes(l.node)); if (gone.length) this.last = { code: 'user', nodes: gone, at: this.s() }; }
      return { code: 200, body: this.status() }; }
    if (path === '/extend') { if (keys !== 'hours' || !hrs(b.hours)) return { code: 400, body: {} }; if (!this.links.length) return { code: 409, body: {} }; this.ends = this.s() + b.hours * 3600; return { code: 200, body: this.status() }; }
    return { code: 404, body: {} }; }
  posts(path) { return this.log.filter(x => x.method === 'POST' && (!path || x.path === path)); }
}
