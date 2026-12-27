// The throwaway browser profile of every test here. A brand-new profile makes Chrome and Edge try an EMPTY Windows password once, to learn whether the account has one:
// that is one failed sign-in per start, and ten in ten minutes locked Christian out of Windows (12-27). Filled in like this, the browser does not ask.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
export function seedProfile(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'Local State');
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ password_manager: {
    os_password_blank: false,
    os_password_last_changed: String(BigInt(Date.now() + 11644473600000) * 1000n) } }));
  return dir;
}
export const freshProfile = prefix => seedProfile(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
