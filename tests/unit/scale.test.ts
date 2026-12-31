import { describe, expect, it } from 'vitest';
import { newSection, newStrip, type Pt, type Section, type Strip } from '../../src/core/model';
import { followScale, isMeasurable, MAX_LENGTH, measured, perMetre, type Scale } from '../../src/core/scale';

const scale: Scale = { points: [[0, 0], [60, 80]], length: 0.5 }; // prettier-ignore
const strip = (...sections: Section[]) => newStrip(1, 's', sections);
const follow = (s: Section, by: Scale | null = scale) => (followScale([measured(strip(s))], by)[0] as Strip).sections[0]!;

describe('scale of the photo (SIM-06)', () => {
  it('is only usable with a length and a visible line', () => {
    expect(perMetre(scale)).toBe(200);
    expect(perMetre(null)).toBeNull();
    expect(perMetre({ ...scale, length: null })).toBeNull();
    expect(perMetre({ points: [[5, 5], [5, 5]], length: 1 })).toBeNull(); // prettier-ignore
  });

  it.each<[string, Section, Partial<Section>]>([
    ['line with a corner', newSection('line', [[0, 0], [200, 0], [200, 100]]), { length: 1.5 }], // prettier-ignore
    ['rectangle', newSection('rect', [[0, 0], [400, 100]]), { width: 2, height: 0.5, length: 5 }], // prettier-ignore
    ['circle', newSection('circle', [[0, 0], [200, 0]]), { length: 3.14 }], // prettier-ignore
    ['half circle as arc', newSection('arc', [[0, 0], [100, -100], [200, 0]]), { length: 1.57 }], // prettier-ignore
  ])('measures: %s', (_, section, size) => expect(follow(section)).toMatchObject(size));

  it('stays within the limits of the input fields', () => {
    const far: Pt[] = [[0, 0], [1200, 0]]; // prettier-ignore
    expect(follow(newSection('line', far), { points: [[0, 0], [15, 0]], length: 200 }).length).toBe(MAX_LENGTH); // prettier-ignore
  });

  it('leaves typed sizes alone and keeps the last size without a scale', () => {
    const typed = strip(newSection('line', [[0, 0], [400, 0]], 7)); // prettier-ignore
    expect(followScale([typed], scale)[0]).toBe(typed);
    const kept = follow(newSection('line', [[0, 0], [400, 0]], 7), null); // prettier-ignore
    expect(kept).toMatchObject({ length: 7, measured: false });
  });

  it('can measure a single section', () => {
    const line = () => newSection('line', [[0, 0], [400, 0]], 7); // prettier-ignore
    const one = measured(strip(line(), line()), 1) as Strip;
    expect(one.sections.map((s) => s.measured)).toEqual([false, true]);
    expect([isMeasurable(one), isMeasurable(one, 0), isMeasurable(one, 1)]).toEqual([true, true, false]);
  });
});
