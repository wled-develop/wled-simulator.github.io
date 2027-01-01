/** One run, equal to the reference pictures in tests/unit/engine-runs.ts. The ESP32 side takes it from the simulator's result file. */
export const job = (setup, fx, frames) => ({
  seed: 4711,
  time: Date.UTC(2026, 11, 28, 10, 8, 30) / 1000,
  len: setup === 'matrix16' ? 256 : 300,
  matrix: setup === 'matrix16' ? 16 : 0,
  frames,
  state: { on: true, bri: 255, transition: 0, seg: [{ id: 0, fx, fxdef: true, col: ['FFA000', '000000', '0000FF'] }] },
});
