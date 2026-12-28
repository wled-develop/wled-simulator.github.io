// CI only (engine.yml, main): store the engine builds as releases, so other runs need no compiler.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { engineTag, files, OUT, sha256, versions } from './engine-lib.mjs';

if (!process.env.GITHUB_ACTIONS) throw new Error('Nur im Workflow „Engine“ ausführen');
const gh = (...args) => execFileSync('gh', args, { stdio: 'inherit' });
for (const [version, spec] of Object.entries(versions)) {
  const tag = engineTag(version);
  try {
    execFileSync('gh', ['release', 'view', tag], { stdio: 'ignore' });
    console.log(`${tag}: schon veröffentlicht`);
    continue;
  } catch {
    // not published yet
  }
  const names = files(version);
  writeFileSync(`${OUT}/SHA256SUMS`, names.map((n) => `${sha256(readFileSync(`${OUT}/${n}`))}  ${n}\n`).join(''));
  const notes = `WLED ${spec.tag} (https://github.com/wled/WLED/tree/${spec.commit}) compiled to WebAssembly with Emscripten ${spec.emscripten}. EUPL-1.2, source: this repository, folder engine/.`;
  gh(
    'release',
    'create',
    tag,
    ...[...names, 'SHA256SUMS'].map((n) => `${OUT}/${n}`),
    'public/licenses.txt',
    '--title',
    `WLED engine ${version}`,
    '--notes',
    notes,
    '--target',
    process.env.GITHUB_SHA,
  );
}
