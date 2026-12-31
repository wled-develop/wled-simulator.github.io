import type { Matrix, Pt, Section, Strip, Wiring } from './model';

export const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const shift = (p: Pt, d: Pt): Pt => [p[0] + d[0], p[1] + d[1]];
export const pathLength = (path: Pt[]): number => path.slice(1).reduce((sum, p, i) => sum + dist(path[i]!, p), 0);
const mix = (a: Pt, b: Pt, f: number): Pt => [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];

/** Smallest side of rectangles and matrices, distance at which points snap */
const MIN_SIDE = 14;
export const SNAP = 14;

/** clockwise from the top left */
export function corners(points: Pt[]): [Pt, Pt, Pt, Pt] {
  const [a, b] = points as [Pt, Pt];
  return [[...a], [b[0], a[1]], [...b], [a[0], b[1]]];
}
/** top left and bottom right of any two points */
export const box = (a: Pt, b: Pt): [Pt, Pt] => [
  [Math.min(a[0], b[0]), Math.min(a[1], b[1])],
  [Math.max(a[0], b[0]), Math.max(a[1], b[1])],
];

const circleOf = (points: Pt[]) => {
  const [a, b] = points as [Pt, Pt];
  const center = mix(a, b, 0.5);
  return { center, radius: dist(a, b) / 2, angle: Math.atan2(a[1] - center[1], a[0] - center[0]) };
};

function arcOutline(points: Pt[]): Pt[] {
  const [a, b, c] = points as [Pt, Pt, Pt];
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 800) return points; // nearly straight
  const sq = (p: Pt) => p[0] * p[0] + p[1] * p[1];
  const x = (sq(a) * (b[1] - c[1]) + sq(b) * (c[1] - a[1]) + sq(c) * (a[1] - b[1])) / d;
  const y = (sq(a) * (c[0] - b[0]) + sq(b) * (a[0] - c[0]) + sq(c) * (b[0] - a[0])) / d;
  const radius = Math.hypot(a[0] - x, a[1] - y);
  const full = 2 * Math.PI;
  const angle = (p: Pt) => Math.atan2(p[1] - y, p[0] - x);
  const norm = (v: number) => ((v % full) + full) % full;
  const from = angle(a);
  let sweep = norm(angle(c) - from);
  if (norm(angle(b) - from) > sweep) sweep -= full; // the middle point decides the direction
  return Array.from({ length: 65 }, (_, k) => [
    x + radius * Math.cos(from + (sweep * k) / 64),
    y + radius * Math.sin(from + (sweep * k) / 64),
  ]);
}

/** The drawn shape as a polyline; rectangles and circles begin at their start point (SIM-16) */
export function outline(s: Section): Pt[] {
  if (s.shape === 'line') return s.points;
  if (s.shape === 'arc') return arcOutline(s.points);
  if (s.shape === 'circle') {
    const { center, radius, angle } = circleOf(s.points);
    return Array.from({ length: 73 }, (_, k) => {
      const a = angle + s.start + (k * Math.PI) / 36;
      return [center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)];
    });
  }
  const edge = Math.floor(s.start);
  const part = s.start - edge;
  const c = corners(s.points);
  const at = (k: number): Pt => c[(edge + k) % 4]!;
  if (part === 0) return [at(0), at(1), at(2), at(3), at(0)];
  const p = mix(at(0), at(1), part);
  return [p, at(1), at(2), at(3), at(0), [...p]];
}
/** outline in data direction */
export const path = (s: Section): Pt[] => (s.reversed ? [...outline(s)].reverse() : outline(s));
export const firstPoint = (s: Strip): Pt => path(s.sections[0]!)[0]!;
export const lastPoint = (s: Strip): Pt => path(s.sections.at(-1)!).at(-1)!;
export const isClosed = (s: Section): boolean => s.shape === 'rect' || s.shape === 'circle';

/** n points in the middle of n equal pieces of the path */
export function along(line: Pt[], n: number): Pt[] {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + dist(line[i - 1]!, line[i]!));
  const total = at.at(-1) || 1;
  const result: Pt[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = ((k + 0.5) / n) * total;
    while (j < at.length - 1 && at[j]! < d) j++;
    result.push(mix(line[j - 1]!, line[j]!, (d - at[j - 1]!) / (at[j]! - at[j - 1]! || 1)));
  }
  return result;
}

/** LED positions of a section. In a rectangle the entered width and height decide how many LEDs each side gets (SIM-17). */
export function sectionLeds(s: Section, n: number): Pt[] {
  if (s.shape !== 'rect') return along(path(s), n);
  const [a, b] = s.points as [Pt, Pt];
  const real: Section = {
    ...s,
    points: [
      [0, 0],
      [s.width, s.height],
    ],
  };
  return along(path(real), n).map(([x, y]) => [a[0] + (x / s.width) * (b[0] - a[0]), a[1] + (y / s.height) * (b[1] - a[1])]);
}

/** Column and row of all cells of a grid in the order of the wiring, as in WLED's setUpMatrix() */
export function wired(cols: number, rows: number, { first, vertical, serpentine }: Wiring): Pt[] {
  const right = first === 1 || first === 2;
  const bottom = first > 1;
  const [lines, perLine] = vertical ? [cols, rows] : [rows, cols];
  const result: Pt[] = [];
  for (let l = 0; l < lines; l++) {
    for (let k = 0; k < perLine; k++) {
      const inLine = serpentine && l % 2 ? perLine - 1 - k : k;
      const [x, y] = vertical ? [l, inLine] : [inLine, l];
      result.push([right ? cols - 1 - x : x, bottom ? rows - 1 - y : y]);
    }
  }
  return result;
}
/** Column and row of each panel, in the order of the data */
export const panelCells = (m: Matrix): Pt[] => wired(m.panels.across, m.panels.down, m.panels);

/** The panels as drawn, in the order of the data */
export function panelBoxes(m: Matrix): [Pt, Pt][] {
  const [a, b] = m.points;
  const w = (b[0] - a[0]) / m.panels.across;
  const h = (b[1] - a[1]) / m.panels.down;
  return panelCells(m).map(([x, y]) => [
    [a[0] + x * w, a[1] + y * h],
    [a[0] + (x + 1) * w, a[1] + (y + 1) * h],
  ]);
}
/** Corner at which the data comes in */
export const matrixStart = (m: Matrix): Pt => corners(panelBoxes(m)[0]!)[m.firstLed]!;

/** LED centres of a matrix in the order of the wiring, i.e. the order in which the engine returns the pixels */
export function matrixLeds(m: Matrix): Pt[] {
  const leds = wired(m.cols, m.rows, { first: m.firstLed, vertical: m.vertical, serpentine: m.serpentine });
  return panelBoxes(m).flatMap(([a, b]) => {
    const w = (b[0] - a[0]) / m.cols;
    const h = (b[1] - a[1]) / m.rows;
    return leds.map(([x, y]): Pt => [a[0] + (x + 0.5) * w, a[1] + (y + 0.5) * h]);
  });
}

/** Points the visitor can drag */
export const handles = (shape: Shape2D, points: Pt[]): Pt[] => (shape === 'rect' || shape === 'matrix' ? corners(points) : points);
type Shape2D = Section['shape'] | 'matrix';

export function moveHandle(shape: Shape2D, points: Pt[], index: number, to: Pt): Pt[] {
  if (shape !== 'rect' && shape !== 'matrix') return points.map((p, k) => (k === index ? [...to] : [...p]));
  const [a, b] = points as [Pt, Pt];
  const left = index === 0 || index === 3;
  const top = index < 2;
  return [
    [left ? Math.min(to[0], b[0] - MIN_SIDE) : a[0], top ? Math.min(to[1], b[1] - MIN_SIDE) : a[1]],
    [left ? b[0] : Math.max(to[0], a[0] + MIN_SIDE), top ? b[1] : Math.max(to[1], a[1] + MIN_SIDE)],
  ];
}

export function nearestCorner(points: Pt[], p: Pt): number {
  const d = corners(points).map((c) => dist(c, p));
  return d.indexOf(Math.min(...d));
}

/** Start value of a closed shape for a point near its outline; corners and the middle of an edge snap (SIM-16) */
export function startAt(s: Section, p: Pt): number {
  if (s.shape === 'circle') {
    const { center, angle } = circleOf(s.points);
    return Math.atan2(p[1] - center[1], p[0] - center[0]) - angle;
  }
  const c = corners(s.points);
  let best = Infinity;
  let start = 0;
  c.forEach((from, edge) => {
    const to = c[(edge + 1) % 4]!;
    const length = dist(from, to) || 1;
    const raw = ((p[0] - from[0]) * (to[0] - from[0]) + (p[1] - from[1]) * (to[1] - from[1])) / length ** 2;
    let part = Math.min(1, Math.max(0, raw));
    const d = dist(p, mix(from, to, part));
    if (d >= best) return;
    best = d;
    if (part * length < SNAP) part = 0;
    else if ((1 - part) * length < SNAP) part = 1;
    else if (Math.abs(part - 0.5) * length < 10) part = 0.5;
    start = (edge + part) % 4;
  });
  return start;
}
