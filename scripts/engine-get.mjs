// Provide the WLED engines for the current sources: already there -> release of this repo -> build.
//   npm run engine:get
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { engineTag, files, isCurrent, OUT, REPO, sha256, versions, writeStamp } from './engine-lib.mjs';

const owner = process.env.GITHUB_REPOSITORY_OWNER ?? 'wled-develop';

async function download(tag, version) {
  const get = async (name) => {
    const r = await fetch(`https://github.com/${owner}/${REPO}/releases/download/${tag}/${name}`);
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  };
  const sums = await get('SHA256SUMS');
  if (!sums) return false;
  const expected = Object.fromEntries(
    sums
      .toString()
      .trim()
      .split('\n')
      .map((l) => l.split(/\s+/).reverse()),
  );
  const loaded = [];
  for (const name of files(version)) {
    const data = await get(name);
    if (!data || sha256(data) !== expected[name]) throw new Error(`${tag}/${name}: Prüfsumme stimmt nicht`);
    loaded.push([name, data]);
  }
  writeStamp(version, null);
  for (const [name, data] of loaded) writeFileSync(`${OUT}/${name}`, data);
  writeStamp(version, tag);
  return true;
}

mkdirSync(OUT, { recursive: true });
for (const version of Object.keys(versions)) {
  const tag = engineTag(version);
  if (isCurrent(version)) {
    console.log(`${tag}: vorhanden`);
    continue;
  }
  if (await download(tag, version)) console.log(`${tag}: aus dem Release geladen`);
  else {
    console.log(`${tag}: kein Release, wird gebaut`);
    execFileSync(process.execPath, ['scripts/engine-build.mjs', version], { stdio: 'inherit' });
  }
}
