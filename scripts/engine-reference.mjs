// Record the fingerprints of all effects again (only after checking an intended change).
import { spawnSync } from 'node:child_process';

const r = spawnSync(process.execPath, ['scripts/run-vitest.mjs', 'run', 'tests/unit/engine.reference'], {
  stdio: 'inherit',
  env: { ...process.env, ENGINE_REFERENCE: '1' },
});
process.exit(r.status ?? 1);
