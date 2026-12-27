// No browser is started here. Every program in this folder that starts one must take its profile from profile.mjs (see there why).   node dmrptt/test/profile.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url';
import { freshProfile } from './profile.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), me = path.basename(fileURLToPath(import.meta.url)); let n = 0;
for (const f of fs.readdirSync(here)) {
  if (!/\.(mjs|js|cjs|py)$/.test(f) || f === me || f === 'profile.mjs') continue;
  const s = fs.readFileSync(path.join(here, f), 'utf8'), starts = s.split('--user-data-dir').length - 1; if (!starts && !/--headless/.test(s)) continue;
  assert.match(s, /import \{ freshProfile \} from '\.\/profile\.mjs';/, f + ': takes its profile from profile.mjs');
  assert.equal(s.split("= freshProfile('").length - 1, starts, f + ': one seeded profile for each start'); assert.ok(!/mkdtempSync\([^;]*chrome/i.test(s), f + ': makes a profile of its own'); n += starts;
}
assert.ok(n >= 12, 'the starts were found: ' + n);
const d = freshProfile('seed-check-'); try { const p = JSON.parse(fs.readFileSync(path.join(d, 'Local State'), 'utf8')).password_manager; assert.equal(p.os_password_blank, false);
  const at = Number(BigInt(p.os_password_last_changed) / 1000n) - 11644473600000; assert.ok(Math.abs(at - Date.now()) < 60000, 'the time is now, counted from 1601'); } finally { fs.rmSync(d, { recursive: true, force: true }); }
console.log('profile: ' + n + ' browser starts, all with a filled-in profile');
