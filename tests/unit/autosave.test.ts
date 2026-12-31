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

it('reports a damaged project and keeps it', () => {
  localStorage.setItem('wled-simulator-project', '{"app":');
  expect(loadSaved()).toBe('unreadable');
  expect(localStorage.getItem('wled-simulator-project-unreadable')).toBe('{"app":');
});

it('loads the drawing without a damaged photo', () => {
  useApp.getState().change({ brightness: 94 });
  vi.runAllTimers();
  localStorage.setItem('wled-simulator-photo', 'https://example.com/a.jpg');
  expect(loadSaved()).toMatchObject({ brightness: 94, photo: null });
});

it('saves the drawing even if the photo does not fit', () => {
  const real = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem')!.value as Storage['setItem'];
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key.endsWith('photo')) throw new DOMException('full', 'QuotaExceededError');
    real.call(this, key, value);
  });
  useApp.getState().change({ brightness: 95, photo: PHOTO });
  useApp.getState().change({ scale: { points: [[0, 0], [100, 0]], length: 1 } }); // prettier-ignore
  vi.runAllTimers();
  expect(useApp.getState().unsaved).toBe(true);
  expect(loadSaved()).toMatchObject({ brightness: 95, photo: null, scale: null });
});

it('writes its own photo again after another tab replaced it', () => {
  useApp.getState().change({ photo: PHOTO });
  vi.runAllTimers();
  const theirs = 'data:image/jpeg;base64,BBBB';
  localStorage.setItem('wled-simulator-photo', theirs);
  dispatchEvent(new StorageEvent('storage', { key: 'wled-simulator-photo', newValue: theirs }));
  useApp.getState().change({ brightness: 96 });
  vi.runAllTimers();
  expect(loadSaved()).toMatchObject({ brightness: 96, photo: PHOTO });
});
