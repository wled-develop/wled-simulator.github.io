import { beforeEach, describe, expect, it } from 'vitest';
import de from '../../src/app/locales/de.json';
import en from '../../src/app/locales/en.json';
import { useApp } from '../../src/app/store';
import { measured } from '../../src/core/scale';
import { newSection, newStrip } from '../../src/core/model';

const strip = (id: number) =>
  newStrip(id, `s${id}`, [
    newSection('line', [
      [0, 0],
      [9, 0],
    ]),
  ]);
const app = () => useApp.getState();
const names = () => app().items.map((i) => i.name);

beforeEach(() =>
  useApp.setState({
    items: [strip(1)],
    past: [],
    future: [],
    lastKey: null,
    photo: null,
    scene: 'living',
    scale: null,
    selection: { ids: [], section: null },
  }),
);

describe('undo and redo (SIM-09, SIM-12)', () => {
  it('brings back the background picture of the example (SIM-71)', () => {
    app().change({ items: [strip(2)], scene: 'roof' });
    app().undo();
    expect(app().scene).toBe('living');
    app().redo();
    expect(app().scene).toBe('roof');
  });
  it('goes back and forth; a new change ends "redo"', () => {
    app().change({ items: [...app().items, strip(2)] });
    app().select({ ids: [2], section: null });
    app().undo();
    expect(names()).toEqual(['s1']);
    expect(app().selection.ids).toEqual([]);
    app().redo();
    expect(names()).toEqual(['s1', 's2']);
    app().undo();
    app().change({ brightness: 5 });
    expect(app().future).toEqual([]);
  });

  it('makes one step of a drag and of typing', () => {
    for (const name of ['a', 'ab', 'abc']) app().update(1, (i) => ({ ...i, name }), 'name-1');
    for (const brightness of [1, 2, 3]) app().change({ brightness }, 'drag1');
    expect(app().past).toHaveLength(2);
    app().undo();
    app().undo();
    expect(names()).toEqual(['s1']);
  });

  it('brings back the view only if the step replaced it', () => {
    useApp.setState({ photoLevel: 10, glow: 20 });
    app().change({ items: [], photoLevel: 1, glow: 2 });
    app().undo();
    expect(app()).toMatchObject({ photoLevel: 10, glow: 20 });
    app().redo();
    expect(app()).toMatchObject({ photoLevel: 1, glow: 2 });
    app().change({ brightness: 7 });
    useApp.setState({ glow: 33 });
    app().undo();
    expect(app().glow).toBe(33);
  });

  it('takes back an unfinished drag without a trace', () => {
    app().change({ items: [...app().items, strip(2)] }, 'drag7');
    app().cancel('drag7');
    expect(names()).toEqual(['s1']);
    expect([app().past, app().future]).toEqual([[], []]);
  });
});

it('has the same texts in both languages (SIM-73)', () => {
  const keys = (o: object, p = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`]));
  expect(keys(en)).toEqual(keys(de));
});

describe('scale of the photo (SIM-06)', () => {
  const lengths = () => app().items.flatMap((i) => (i.kind === 'strip' ? i.sections.map((s) => s.length) : []));
  const scale = (length: number) => ({ points: [[0, 0], [100, 0]] as [[number, number], [number, number]], length }); // prettier-ignore
  const long = () => newStrip(1, 's1', [newSection('line', [[0, 0], [300, 0]])]); // prettier-ignore

  it('changes measured lengths only, in one step for "undo"', () => {
    useApp.setState({ items: [measured(long()), { ...long(), id: 2 }] });
    app().change({ scale: scale(1) });
    expect(lengths()).toEqual([3, 2]);
    app().change({ scale: scale(2) });
    expect(lengths()).toEqual([6, 2]);
    app().undo();
    expect(lengths()).toEqual([3, 2]);
    expect(app().scale?.length).toBe(1);
  });

  it('another photo ends the scale, but the lengths stay', () => {
    useApp.setState({ items: [measured(long())] });
    app().change({ scale: scale(1) });
    app().change({ photo: 'data:new' });
    expect(app().scale).toBeNull();
    app().undo();
    expect(app().scale?.length).toBe(1);
    app().redo();
    app().change({ scale: scale(5) });
    expect(lengths()).toEqual([3]);
  });
});
