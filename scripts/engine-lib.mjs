// Shared by the engine scripts: identification of an engine build by its inputs.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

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
    .filter((f) => !f.startsWith('engine/generated/') && f !== 'engine/versions.json' && !f.endsWith('.md') && !f.endsWith('.d.mts'));
  for (const f of [...inputs, 'scripts/engine-build.mjs'].sort()) hash.update(f).update(readFileSync(f, 'utf8').replaceAll('\r\n', '\n'));
  return `engine-${version}-${hash.digest('hex').slice(0, 10)}`;
}

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** The stamp names the sources and the content of the files, so an old or half written engine is never taken as current. */
const stampFile = (version) => `${OUT}/wled-${version}.stamp`;
const stampText = (version, tag) => [tag, ...files(version).map((f) => sha256(readFileSync(`${OUT}/${f}`)))].join('\n');
export function writeStamp(version, tag) {
  if (tag === null) rmSync(stampFile(version), { force: true });
  else writeFileSync(stampFile(version), stampText(version, tag));
}
export const isCurrent = (version) =>
  [stampFile(version), ...files(version).map((f) => `${OUT}/${f}`)].every((f) => existsSync(f)) &&
  readFileSync(stampFile(version), 'utf8') === stampText(version, engineTag(version));
