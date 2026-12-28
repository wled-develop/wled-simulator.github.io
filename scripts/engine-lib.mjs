// Shared by the engine scripts: identification of an engine build by its inputs.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

export const OUT = 'src/engine/generated';
export const REPO = 'wled-simulator.github.io';
export const versions = JSON.parse(readFileSync('engine/versions.json', 'utf8'));
export const files = (version) => [`wled-${version}.mjs`, `wled-${version}.wasm`];

/** Release tag of the build that belongs to the current sources, e.g. engine-16.1.0-1a2b3c4d5e. */
export function engineTag(version) {
  const hash = createHash('sha256').update(JSON.stringify(versions[version]));
  const inputs = readdirSync('engine', { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => `${e.parentPath}/${e.name}`.replaceAll('\\', '/'))
    .filter((f) => !f.startsWith('engine/generated/') && f !== 'engine/versions.json' && !f.endsWith('.md'));
  for (const f of [...inputs, 'scripts/engine-build.mjs'].sort()) hash.update(f).update(readFileSync(f, 'utf8').replaceAll('\r\n', '\n'));
  return `engine-${version}-${hash.digest('hex').slice(0, 10)}`;
}

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
