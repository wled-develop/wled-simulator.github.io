import { beforeEach, describe, expect, it } from 'vitest';
import { startGesture } from '../../src/app/gestures';
import { useApp } from '../../src/app/store';
import type { Pt } from '../../src/core/model';

const names = { strip: String, matrix: String };
const app = () => useApp.getState();
const drag = (from: Pt, to: Pt, during?: () => void) => {
  const g = startGesture(null, from, 1, false, names, () => undefined)!;
  g.move(to);
  during?.();
  g.move(to);
  g.end();
};

beforeEach(() => useApp.setState({ items: [], past: [], future: [], lastKey: null, photo: null, scale: null, tool: 'scale' }));

describe('marking a known distance (SIM-06)', () => {
  it('draws a line, moves one end and starts anew elsewhere, keeping the length', () => {
    drag([100, 100], [300, 100]);
    expect(app().scale).toEqual({ points: [[100, 100], [300, 100]], length: null }); // prettier-ignore
    app().change({ scale: { ...app().scale!, length: 2 } });
    drag([102, 100], [200, 100]);
    expect(app().scale).toEqual({ points: [[200, 100], [300, 100]], length: 2 }); // prettier-ignore
    drag([500, 500], [500, 700]);
    expect(app().scale).toEqual({ points: [[500, 500], [500, 700]], length: 2 }); // prettier-ignore
  });

  it('a click or a very short line changes nothing', () => {
    drag([100, 100], [101, 100]);
    drag([100, 100], [110, 100]);
    expect(app()).toMatchObject({ scale: null, past: [] });
  });

  it('does not put the old scale on a photo that arrives during the drag', () => {
    drag([100, 100], [300, 100], () => app().change({ photo: 'data:new' }));
    expect(app().scale).toBeNull();
  });
});
