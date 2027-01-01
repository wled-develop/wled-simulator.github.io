import { newMatrix, newSection, newStrip, type Item, type Pt, type Strip } from './model';
import { sampleItems } from './sample';

/** Examples to start from (SIM-71). Each one has a background picture of the same name; "living" is the first visit. */
export const SCENES = ['living', 'stairs', 'roof', 'panels'] as const;
export type Scene = (typeof SCENES)[number];
export const isScene = (v: unknown): v is Scene => SCENES.includes(v as Scene);

const line = (points: Pt[], length: number) => newSection('line', points, length);

/** Front edge of step k (0 = bottom), as drawn in assets/stairs.svg */
const STEPS = 8;
function step(k: number): Pt[] {
  const half = 330 - 22 * k;
  const edge: Pt[] = [
    [640 - half, 690 - 66 * k],
    [640 + half, 690 - 66 * k],
  ];
  return k % 2 ? edge.reverse() : edge; // back and forth, so the cables between the steps are short
}

/** `name` translates "example.<key>" */
export function exampleItems(scene: Scene, name: (key: string) => string): Item[] {
  const strip = (id: number, key: string, sections: Strip['sections'], more: Partial<Strip>): Strip => ({
    ...newStrip(id, name(key), sections),
    ...more,
  });
  switch (scene) {
    case 'living':
      return sampleItems({ matrix: name('matrix'), tv: name('tv'), ceiling: name('ceiling'), sideboard: name('sideboard') });
    case 'stairs': {
      const steps = Array.from({ length: STEPS }, (_, k) => line(step(k), 0.9));
      const look: Partial<Strip> = { effect: 3, settings: { sx: 110 }, colors: ['#ffa040', '#000000', '#0040ff'] }; // Wipe
      return [strip(1, 'steps', steps, { type: 'cob-rgb-24v', perM: 240, group: 12, ...look })];
    }
    case 'roof': {
      const eaves: Pt[] = [
        [150, 345],
        [640, 95],
        [1130, 345],
      ];
      const garland: Pt[] = [
        [770, 440],
        [890, 520],
        [1010, 440],
      ];
      const door: Pt[] = [
        [310, 700],
        [310, 470],
        [470, 470],
        [470, 700],
      ];
      return [
        strip(1, 'eaves', [line(eaves, 12)], { type: 'ws2811-24v', group: 6, effect: 67 }), // Colorwaves
        strip(2, 'garland', [newSection('arc', garland, 5)], { type: 'string-ws2811-12v', perM: 10, effect: 80 }), // Twinklefox
        strip(3, 'door', [line(door, 5.2)], { type: 'ws2811-24v', group: 6, effect: 0, colors: ['#ffb060', '#000000', '#0040ff'] }),
      ];
    }
    case 'panels': {
      const field: [Pt, Pt] = [
        [430, 160],
        [850, 580],
      ];
      const matrix = newMatrix(1, name('matrix'), field);
      return [{ ...matrix, effect: 173, panels: { ...matrix.panels, across: 2, down: 2 } }];
    }
  }
}
