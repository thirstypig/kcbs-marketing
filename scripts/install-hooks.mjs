// Installs the reviewed git hooks from .githooks/ into this clone's .git/hooks/.
// Run by `npm install` (package.json "prepare"). Copying, rather than pointing
// core.hooksPath at .githooks/, means checking out someone else's branch can't swap
// in different hook code: the hooks only change when you run `npm install` again.
import { copyFileSync, chmodSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

let hooksDir;
// Undo the older setup that pointed git at the working tree. Must run before asking git
// for the hooks folder, or git would answer with the old setting.
try { execFileSync('git', ['config', '--unset', 'core.hooksPath'], { stdio: 'ignore' }); } catch {}
try {
  hooksDir = execFileSync('git', ['rev-parse', '--git-path', 'hooks'], { encoding: 'utf8' }).trim();
} catch {
  process.exit(0); // not a git checkout (e.g. a CI tarball): nothing to install
}
mkdirSync(hooksDir, { recursive: true });
for (const hook of ['pre-push']) {
  const src = join('.githooks', hook);
  if (!existsSync(src)) continue;
  copyFileSync(src, join(hooksDir, hook));
  chmodSync(join(hooksDir, hook), 0o755);
  console.log(`installed git hook: ${hook}`);
}
