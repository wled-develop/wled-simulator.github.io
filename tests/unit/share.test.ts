import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadSaved, showShared, startAutosave } from '../../src/app/autosave';
import { fetchShared, isShareId, sharedProject, shareLink, upload } from '../../src/app/share';
import { useApp } from '../../src/app/store';
import type { SavedProject } from '../../src/core/project';
import { sampleItems } from '../../src/core/sample';

const PHOTO = 'data:image/jpeg;base64,AAAA';
const ID = '20270101120000abcDEF1234';
const SCALE: SavedProject['scale'] = { points: [[0, 0], [100, 0]], length: 1 }; // prettier-ignore
const items = () => sampleItems({ matrix: 'M', tv: 'TV', ceiling: 'C', sideboard: 'S' });
const app = () => useApp.getState();
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  history.replaceState(null, '', `/?lang=de&link=${ID}`);
  useApp.setState({ items: items(), past: [], future: [], photo: null, scale: null, brightness: 200, lastKey: null, importNotes: [] });
  stop = startAutosave();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  history.replaceState(null, '', '/');
});

it('shares the own photo only if asked, and no notes of an import (SIM-54, SIM-63)', () => {
  const p: SavedProject = { ...app(), photo: PHOTO, scale: SCALE, importNotes: ['reversed' as never] };
  const without = JSON.parse(sharedProject(p, false)) as SavedProject;
  expect(without).toMatchObject({ photo: null, scale: null, importNotes: [] });
  expect(JSON.parse(sharedProject(p, true))).toMatchObject({ photo: PHOTO, scale: SCALE });
  // the scale of an example picture stays
  expect(JSON.parse(sharedProject({ ...p, photo: null }, false))).toMatchObject({ scale: SCALE });
  expect(Object.keys(without)).not.toContain('past');
});

it('a shared project does not replace the saved one until the visitor changes it (SIM-61)', () => {
  app().change({ brightness: 90 }); // not yet written when the link is opened
  showShared(() => app().change({ brightness: 10 }));
  app().fillSettings(() => ({ sx: 1 }));
  useApp.setState({ glow: 11 });
  vi.runAllTimers();
  dispatchEvent(new Event('pagehide'));
  expect(app().brightness).toBe(10);
  expect(loadSaved()).toMatchObject({ brightness: 90 });
  // a drag that is taken back changes nothing either
  app().change({ brightness: 12 }, 'drag-1');
  app().cancel('drag-1');
  vi.runAllTimers();
  expect(loadSaved()).toMatchObject({ brightness: 90 });
});

it('saves the shared project after a change, and the page forgets the link', () => {
  showShared(() => app().change({ brightness: 10 }));
  // the click that opened the page has dropped the link already, or not
  history.replaceState(null, '', `/?lang=de&link=${ID}`);
  app().change({ brightness: 20 });
  vi.runAllTimers();
  expect(loadSaved()).toMatchObject({ brightness: 20 });
  expect(location.search).toBe('?lang=de');
});

it('"undo" brings the own project back', () => {
  showShared(() => app().change({ brightness: 10 }));
  app().undo();
  vi.runAllTimers();
  expect(loadSaved()).toMatchObject({ brightness: 200 });
  expect(location.search).toBe('?lang=de');
});

it('tells the reasons of a failure apart', async () => {
  vi.useRealTimers();
  const answer = (status: number, text = '') => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(text, { status })));
  answer(200, ID);
  expect(await upload('{}')).toEqual({ id: ID });
  answer(200, '<html>');
  expect(await upload('{}')).toEqual({ error: 'failed' });
  answer(429);
  expect(await upload('{}')).toEqual({ error: 'busy' });
  expect(await upload('x'.repeat(4_000_001))).toEqual({ error: 'tooBig' });
  answer(404);
  expect(await fetchShared(ID)).toEqual({ error: 'missing' });
  answer(500);
  expect(await fetchShared(ID)).toEqual({ error: 'offline' });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  expect(await upload('{}')).toEqual({ error: 'failed' });
  expect(await fetchShared(ID)).toEqual({ error: 'offline' });
});

it('only loads files of the store', async () => {
  const fetched = vi.fn();
  vi.stubGlobal('fetch', fetched);
  for (const id of ['', '../x', `${ID}/..`, `${ID}1`, 'https://example.com/a']) expect(await fetchShared(id)).toEqual({ error: 'missing' });
  expect(fetched).not.toHaveBeenCalled();
  expect(isShareId(ID)).toBe(true);
  expect(shareLink(ID)).toBe(`${location.origin}/?link=${ID}`);
});
