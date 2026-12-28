// Build the WLED engine: unmodified effect sources of a fixed WLED commit -> WebAssembly.
//   npm run engine:build [-- <version>]      result: src/engine/generated/wled-<version>.{mjs,wasm}
// WLED and Emscripten are fetched into .engine-cache/ (not in git); versions in engine/versions.json.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { esp32Floats } from '../engine/esp32-floats.mjs';
import { extract } from '../engine/extract.mjs';
import { engineTag, writeStamp } from './engine-lib.mjs';

const exec = promisify(execFile);
/** run a compiler step; on failure show only the error lines */
const run = (cmd, args, opts) =>
  exec(cmd, args, opts).catch((e) => {
    const lines = String(e.stderr ?? e).split(/\r?\n/);
    const errors = lines.filter((l) => /error:/.test(l) && !l.startsWith('emcc:') && !l.startsWith('em++:'));
    console.error((errors.length ? errors : lines).slice(0, 40).join('\n'));
    process.exit(1);
  });
const versions = JSON.parse(readFileSync('engine/versions.json', 'utf8'));
const version = process.argv[2] ?? Object.keys(versions).at(-1);
const spec = versions[version];
if (!spec) throw new Error(`Unbekannte WLED-Version ${version}`);

const win = process.platform === 'win32';
const cache = resolve('.engine-cache');
const src = join(cache, `WLED-${version}`);
const sdk = join(cache, 'emsdk');
const gen = resolve('engine/generated');
const obj = join(cache, `obj-${version}`);
const out = resolve('src/engine/generated');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

mkdirSync(cache, { recursive: true });
if (!existsSync(src))
  git('-c', 'advice.detachedHead=false', 'clone', '-q', '--depth', '1', '--branch', spec.tag, 'https://github.com/wled/WLED.git', src);
const commit = git('-C', src, 'rev-parse', 'HEAD');
if (commit !== spec.commit) throw new Error(`WLED ${spec.tag}: Commit ${commit} statt ${spec.commit}`);
if (git('-C', src, 'status', '--porcelain')) throw new Error(`${src} wurde verändert`);

const python = win ? 'python' : 'python3';
const sdkVersion = join(sdk, 'upstream/emscripten/emscripten-version.txt');
if (!existsSync(sdkVersion) || !readFileSync(sdkVersion, 'utf8').includes(spec.emscripten)) {
  if (!existsSync(sdk)) git('clone', '-q', '--depth', '1', 'https://github.com/emscripten-core/emsdk.git', sdk);
  for (const cmd of ['install', 'activate']) execFileSync(python, [join(sdk, 'emsdk.py'), cmd, spec.emscripten], { stdio: 'inherit' });
}
const tool = (name) => join(sdk, 'upstream/emscripten', name + (win ? '.exe' : ''));
const env = { ...process.env, EM_CONFIG: join(sdk, '.emscripten') };

const names = readFileSync('engine/globals.txt', 'utf8')
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith('#'));
for (const dir of [gen, obj]) rmSync(dir, { recursive: true, force: true });
for (const dir of [gen, obj, out]) mkdirSync(dir, { recursive: true });
const wled00 = join(src, 'wled00');
for (const [file, text] of Object.entries(extract((f) => readFileSync(join(wled00, f), 'utf8'), spec.tag, names)))
  writeFileSync(join(gen, file), text);

const units = [
  ...['FX', 'FX_fcn', 'FX_2Dfcn', 'FXparticleSystem', 'colors', 'palettes', 'wled_math', 'fontmanager', 'led', 'presets', 'playlist'].map(
    (f) => join(wled00, `${f}.cpp`),
  ),
  ...['fastled_slim/fastled_slim', 'time/Time', 'time/DateStrings'].map((f) => join(wled00, `src/dependencies/${f}.cpp`)),
  ...['json_state', 'util', 'bus'].map((f) => join(gen, `${f}.cpp`)),
  ...['engine', 'globals'].map((f) => resolve(`engine/src/${f}.cpp`)),
];
// WLED_PS_DONT_REPLACE_FX: set in all official builds (platformio.ini), otherwise classic effects are missing
const flags = [
  '-O2',
  '-std=gnu++20',
  '-Uunix',
  '-w',
  '-DWLED_PS_DONT_REPLACE_FX',
  `-I${resolve('engine')}`,
  `-I${resolve('engine/shim')}`,
  `-I${wled00}`,
];
flags.push('-include', resolve('engine/shim/sim_wled.h'));

const objects = units.map((u, i) => join(obj, `${i}.o`));
const queue = units.map((_, i) => i);
let conversions = 0;
const worker = async () => {
  for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
    const extra = units[i].endsWith('globals.cpp') ? ['-DSIM_DEFINE_GLOBALS'] : [];
    // source -> unoptimised IR -> ESP32 float conversions -> optimised object file
    const ll = `${objects[i]}.ll`;
    const opts = { env, maxBuffer: 1 << 26 };
    await run(tool('emcc'), [...flags, ...extra, '-S', '-emit-llvm', '-Xclang', '-disable-llvm-passes', units[i], '-o', ll], opts);
    const { ir, count } = esp32Floats(readFileSync(ll, 'utf8'));
    conversions += count;
    writeFileSync(ll, ir);
    await run(tool('emcc'), ['-c', '-O2', '-w', ll, '-o', objects[i]], opts);
  }
};
await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, worker));

writeStamp(version, null); // not valid until both files are written
const target = join(out, `wled-${version}.mjs`);
const settings = ['ALLOW_MEMORY_GROWTH=1', 'MODULARIZE=1', 'EXPORT_ES6=1', 'ENVIRONMENT=web,worker,node', 'STACK_SIZE=1MB'];
settings.push('EXPORTED_RUNTIME_METHODS=ccall,UTF8ToString,HEAPU32');
await run(tool('em++'), [...objects, '-O2', ...settings.map((s) => `-s${s}`), '-o', target], { env, maxBuffer: 1 << 26 });
writeStamp(version, engineTag(version));
console.log(`WLED ${version} gebaut (${conversions} Umwandlungen wie am ESP32): ${target}`);
