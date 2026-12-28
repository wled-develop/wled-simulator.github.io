// Provide the WLED engines for the current sources: already there -> release of this repo -> build.
//   npm run engine:get
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { engineTag, files, OUT, REPO, sha256, versions } from './engine-lib.mjs';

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
  for (const name of files(version)) {
    const data = await get(name);
    if (!data || sha256(data) !== expected[name]) throw new Error(`${tag}/${name}: Prüfsumme stimmt nicht`);
    writeFileSync(`${OUT}/${name}`, data);
  }
  return true;
}

mkdirSync(OUT, { recursive: true });
for (const version of Object.keys(versions)) {
  const tag = engineTag(version);
  const stamp = `${OUT}/wled-${version}.tag`;
  const current = existsSync(stamp) && readFileSync(stamp, 'utf8') === tag && files(version).every((f) => existsSync(`${OUT}/${f}`));
  if (current) {
    console.log(`${tag}: vorhanden`);
    continue;
  }
  if (await download(tag, version)) console.log(`${tag}: aus dem Release geladen`);
  else {
    console.log(`${tag}: kein Release, wird gebaut`);
    execFileSync(process.execPath, ['scripts/engine-build.mjs', version], { stdio: 'inherit' });
  }
  writeFileSync(stamp, tag);
}
