import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadSaved, startAutosave } from '../../src/app/autosave';
import { useApp } from '../../src/app/store';
import { sampleItems } from '../../src/core/sample';

const PHOTO = 'data:image/jpeg;base64,AAAA';
let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  const items = sampleItems({ matrix: 'M', tv: 'TV', ceiling: 'C', sideboard: 'S' });
  useApp.setState({ items, past: [], future: [], photo: null, photoLevel: 35, glow: 60, brightness: 200, unsaved: false, lastKey: null });
  stop = startAutosave();
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('does not save the untouched example, also not when WLED fills in defaults', () => {
  useApp.getState().fillSettings(() => ({ sx: 1 }));
  useApp.getState().select({ ids: [1], section: null });
  vi.runAllTimers();
  expect(loadSaved()).toBeNull();
});

it('saves changes, the view and the photo, and forgets a removed photo (SIM-60)', () => {
  useApp.getState().change({ brightness: 90, photo: PHOTO });
  useApp.setState({ glow: 10 });
  vi.runAllTimers();
  expect(loadSaved()).toMatchObject({ brightness: 90, photo: PHOTO, glow: 10 });
  useApp.getState().undo();
  vi.runAllTimers();
  expect(loadSaved()).toMatchObject({ brightness: 200, photo: null });
  expect(JSON.stringify({ ...localStorage })).not.toContain(PHOTO);
});

it('saves at once when the page is left', () => {
  useApp.getState().change({ brightness: 91 });
  dispatchEvent(new Event('pagehide'));
  expect(loadSaved()).toMatchObject({ brightness: 91 });
});

it('says so when the browser cannot save, until it works again', () => {
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  useApp.getState().change({ brightness: 92 });
  vi.runAllTimers();
  expect(useApp.getState().unsaved).toBe(true);
  full.mockRestore();
  useApp.getState().change({ brightness: 93 });
  vi.runAllTimers();
  expect(useApp.getState().unsaved).toBe(false);
});

it('ignores damaged data', () => {
  localStorage.setItem('wled-simulator-project', '{"app":');
  expect(loadSaved()).toBeNull();
});
