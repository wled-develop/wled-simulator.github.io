import { describe, expect, it } from 'vitest';
import { newMatrix, newSection, newStrip } from '../../src/core/model';
import { FORMAT, readProject, writeProject, type SavedProject } from '../../src/core/project';
import { sampleItems } from '../../src/core/sample';

const items = sampleItems({ matrix: 'M', tv: 'TV', ceiling: 'Decke ü', sideboard: 'S' });
const saved: SavedProject = {
  items,
  brightness: 200,
  photoLevel: -20,
  glow: 60,
  photo: 'data:image/jpeg;base64,/9j/AA==',
  scene: 'stairs',
  scale: { points: [[1, 2], [101, 2]], length: 1.5 }, // prettier-ignore
  importNotes: ['order'],
};
type Raw = Record<string, unknown>;
/** the file with one change */
const changed = (change: (file: Raw & { items: Raw[] }) => void) => {
  const file = JSON.parse(writeProject(saved, '16.1.0')) as Raw & { items: Raw[] };
  change(file);
  return readProject(JSON.stringify(file));
};

describe('project file (SIM-60)', () => {
  it('takes the living room if the background picture is missing or unknown', () => {
    for (const scene of [undefined, 'moon']) expect(changed((f) => (f.scene = scene))).toMatchObject({ project: { scene: 'living' } });
  });
  it('reads a pixel chain with a part of a block per metre as whole blocks', () => {
    const perM = (v: number) => {
      const read = changed((f) => Object.assign(f.items[1]!, { type: 'pixel-ws2818-12v', group: 3, perM: v }));
      return 'project' in read && (read.project.items[1] as { perM: number }).perM;
    };
    expect([1, 5, 30, 2000].map(perM)).toEqual([3, 6, 30, 1998]);
  });
  it('takes the LEDs per pixel from the LED type, also in older projects (SIM-24)', () => {
    const group = (type: string) => {
      const read = changed((f) => Object.assign(f.items[1]!, { type, group: 4 }));
      return 'project' in read && read.project.items[1]!.group;
    };
    const types = ['pixel-ws2818-12v', 'string-ws2811-5v', 'string-ws2811-12v', 'apa106-5v', 'ws2811-12v'];
    expect(types.map(group)).toEqual([3, 1, 1, 1, 3]);
  });
  it('gives back exactly what was saved, and names format and WLED version', () => {
    const json = writeProject(saved, '16.1.0');
    expect(JSON.parse(json)).toMatchObject({ app: 'wled-simulator', format: FORMAT, wled: '16.1.0' });
    expect(readProject(json)).toEqual({ project: saved });
  });

  it('keeps every kind of shape and setting', () => {
    const all = [
      { ...newMatrix(1, 'm', [[1, 2], [30, 40]]), firstLed: 3, vertical: true, gpio: 48, settings: { sx: 0, o1: true, m12: 1 } }, // prettier-ignore
      newStrip(2, '', [newSection('line', [[0, 0], [5.5, 5], [9, 9]]), newSection('circle', [[0, 0], [9, 9]]), newSection('arc', [[0, 0], [5, 5], [9, 0]])]), // prettier-ignore
    ];
    expect(readProject(writeProject({ ...saved, items: all, photo: null }, '16.1.0'))).toEqual({
      project: { ...saved, items: all, photo: null },
    });
  });

  it('reads files from before the scale of the photo (SIM-06)', () => {
    const read = changed((f) => {
      delete f.scale;
      for (const i of f.items) for (const s of (i.sections ?? []) as Raw[]) delete s.measured;
    });
    expect(read).toEqual({ project: { ...saved, scale: null } });
  });

  it('keeps several matrices with panels and outputs, and reads files of format 1 without them (SIM-07)', () => {
    const matrix = newMatrix(1, 'm', [[1, 2], [30, 40]]); // prettier-ignore
    const panels = { across: 3, down: 2, first: 2, vertical: true, serpentine: false };
    const all = [
      { ...matrix, panels, outputs: 2, moreOutputs: [{ gpio: 5, clockGpio: null }] },
      { ...matrix, id: 2 },
    ];
    expect(readProject(writeProject({ ...saved, items: all }, '16.1.0'))).toEqual({ project: { ...saved, items: all } });
    const old = changed((f) => {
      f.format = 1;
      delete f.items[0]!.panels;
      delete f.items[0]!.outputs;
      delete f.items[0]!.moreOutputs;
    });
    expect(old).toEqual({ project: saved });
  });

  it('keeps segments and reads files of format 2 without them (SIM-35)', () => {
    const segments = [0.5, 1].map((from) => ({ from, effect: 3, settings: { sx: 7 }, reverse: true, colors: ['#000000', '#000001', '#000002'] as [string, string, string] })); // prettier-ignore
    const line = newSection('line', [[0, 0], [5, 5]]); // prettier-ignore
    const all = [{ ...newStrip(1, 's', [line, line]), segments }];
    expect(readProject(writeProject({ ...saved, items: all }, '16.1.0'))).toEqual({ project: { ...saved, items: all } });
    const old = changed((f) => {
      f.format = 2;
      for (const i of f.items) delete i.segments;
    });
    expect(old).toEqual({ project: saved });
    const look = { effect: 0, settings: {}, reverse: false, colors: ['#000000', '#000000', '#000000'] };
    const at = (...from: number[]) => changed((f) => (f.items[1]!.segments = from.map((v) => ({ ...look, from: v }))));
    expect(at(0.5)).toHaveProperty('project');
    for (const wrong of [at(0), at(1), at(0.5, 0.5), at(0.6, 0.5)]) expect(wrong).toEqual({ error: 'invalid' });
  });

  it('takes over known fields only (SIM-54)', () => {
    const read = changed((f) => {
      f.wifi = { psk: 'secret' };
      f.items[0]!.mqtt = 'secret';
      (f.items[0]!.settings as Raw).key = 5;
    });
    expect(read).toEqual({ project: saved });
  });

  it.each<[string, (file: Raw & { items: Raw[] }) => void]>([
    ['another program', (f) => (f.app = 'other')],
    ['unknown LED type', (f) => (f.items[0]!.type = 'x')],
    ['missing points', (f) => (f.items[0]!.points = [])],
    ['no sections', (f) => (f.items[1]!.sections = [])],
    ['text instead of a number', (f) => (f.brightness = '200')],
    ['number out of range', (f) => (f.items[1]!.perM = 1e9)],
    ['wrong colour', (f) => (f.items[0]!.colors = ['red', '#000000', '#000000'])],
    ['colour order with a double letter', (f) => (f.items[0]!.colorOrder = 'RGG')],
    ['scale without length', (f) => (f.scale = { points: [[0, 0], [9, 9]], length: 0 })], // prettier-ignore
    ['more panels than WLED has', (f) => (f.items[0]!.panels = { across: 10, down: 2, first: 0, vertical: false, serpentine: true })],
    ['more outputs than pins', (f) => (f.items[0]!.outputs = 2)],
    ['unknown pin of a further output', (f) => (f.items[0]!.moreOutputs = [{ gpio: 99, clockGpio: null }])],
    ['photo from the internet', (f) => (f.photo = 'https://example.com/a.jpg')],
    ['photo that may contain scripts', (f) => (f.photo = 'data:image/svg+xml;base64,AAAA')],
  ])('refuses: %s', (_, change) => expect(changed(change)).toEqual({ error: 'invalid' }));

  it('refuses broken text and names files of a newer format', () => {
    for (const text of ['', '{', '[]', 'null', '5']) expect(readProject(text)).toEqual({ error: 'invalid' });
    expect(changed((f) => (f.format = FORMAT + 1))).toEqual({ error: 'newer' });
  });
});
