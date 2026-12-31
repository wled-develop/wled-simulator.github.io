import { newMatrix, newSection, newStrip, setRectSize, type Item, type Pt } from './model';

const line = (a: Pt, b: Pt, length: number) => newSection('line', [a, b], length);

/** First visit: a living room that already runs (SIM-70, SIM-71) */
export function sampleItems(names: { matrix: string; tv: string; ceiling: string; sideboard: string }): Item[] {
  const tv = newSection('rect', [
    [430, 250],
    [850, 500],
  ]);
  setRectSize(tv, 1.1, 0.6);
  const arc: Pt[] = [
    [90, 190],
    [640, 50],
    [1190, 190],
  ];
  const ceiling = [line([90, 420], arc[0]!, 1.2), newSection('arc', arc, 5), line(arc[2]!, [1190, 262], 0.4)];
  const cob = { type: 'cob-rgb-24v', perM: 240, group: 12, effect: 28 };
  return [
    {
      ...newMatrix(1, names.matrix, [
        [1010, 300],
        [1190, 480],
      ]),
      settings: { pal: 11 },
    },
    newStrip(2, names.tv, [tv]),
    { ...newStrip(3, names.ceiling, ceiling), ...cob },
    { ...newStrip(4, names.sideboard, [line([180, 650], [560, 650], 1.2), line([720, 650], [1100, 650], 1.2)]), effect: 76 },
  ];
}
