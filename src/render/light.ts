import { corners, outline, panelBoxes } from '../core/geometry';
import { housingOf, housings, type Housing, type PixelSpot } from '../core/leds';
import { AREA, isStrip, type Item, type Pt, type Strip } from '../core/model';

export interface Look {
  /** -100 (pale) to 100 (dark), 0 = photo unchanged (SIM-33) */
  photo: number;
  /** glow around the LEDs, 0-100 */
  glow: number;
  /** show the strips more clearly: while drawing and when paused (SIM-18) */
  emphasize: boolean;
}

/** The glow is blurred on a small copy of the picture */
const SCALE = 8;
const SMALL = { width: AREA.width / SCALE, height: AREA.height / SCALE };
const BLUR = [1.6, 6];
const GAMMA = 1 / 2.2;
/** WLED sends gamma corrected values; the screen needs them without */
const SCREEN = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * Math.pow(i / 255, GAMMA)));

/** Steady pixel in a colour like #ff8000, as WLED would send it */
export const wireColor = (hex: string): number =>
  [1, 3, 5].reduce((v, k) => v * 256 + Math.round(255 * Math.pow(parseInt(hex.slice(k, k + 2), 16) / 255, 1 / GAMMA)), 0);

type Rgb = [number, number, number];
/** LEDs that are off */
const OFF_STRIP: Rgb = [23, 26, 32];
const OFF_MATRIX: Rgb = [69, 75, 89];
/** milky domes, and the LEDs of sealed blocks */
const OFF_DOME: Rgb = [112, 117, 124];
/** cables of LEDs in housings: colours from the outside to the inside, with their widths; the last one of `single` leaves two wires */
const CABLES: Record<Housing, [string, number][]> = {
  string: [['#2f7a50', 3.5]],
  single: [
    ['#b7bbc0', 4],
    ['#23262b', 2],
  ],
  pixel: [
    ['#14171a', 5],
    ['#50575e', 1],
  ],
};

/** Screen colour of a pixel (0xWWRRGGBB) or null if it is off; the white channel is mixed in */
export function screenColor(value: number, brightness: number): Rgb | null {
  if (value === 0 || brightness === 0) return null;
  const white = value >>> 24;
  const level = Math.pow(brightness / 255, GAMMA);
  const part = (shift: number) => Math.round(SCREEN[Math.min(255, ((value >>> shift) & 255) + white)]! * level);
  return [part(16), part(8), part(0)];
}

/** An LED as drawn: its light on top of the switched-off body, so that a dim LED never looks darker than one that is off */
export function ledColor(on: Rgb | null, off: Rgb): string {
  const rest = on ? 1 - Math.max(...on) / 255 : 1;
  return `rgb(${off.map((v, i) => Math.round((on?.[i] ?? 0) + v * rest)).join()})`;
}

/** The same light as full colour plus opacity: a dim LED gives a faint glow instead of a dark one that hides the photo */
export function glowColor(color: Rgb): string {
  const max = Math.max(...color);
  if (max === 0) return 'transparent';
  return `rgba(${color.map((v) => Math.round((v * 255) / max)).join()},${(max / 255).toFixed(3)})`;
}

const canvas = () => Object.assign(document.createElement('canvas'), SMALL);
type Context = CanvasRenderingContext2D;

function trace(c: Context, points: Pt[]): void {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
}
/** Adds a circle to the current path */
function dot(c: Context, [x, y]: Pt, radius: number): void {
  c.moveTo(x + radius, y);
  c.arc(x, y, radius, 0, 7);
}
const paler = (color: Rgb): Rgb => {
  const max = Math.max(...color);
  return color.map((v) => Math.round(v + (max - v) * 0.4)) as Rgb;
};

/** Draws the light on top of the photo. */
export class LightRenderer {
  readonly #to: Context;
  readonly #small: Context;
  readonly #blurred: Context[];
  /** strips and housings without light; drawn again only after a change */
  readonly #still: Context;
  #stillOf: [Item[], PixelSpot[], boolean] | null = null;

  constructor(target: HTMLCanvasElement) {
    this.#to = target.getContext('2d')!;
    this.#still = Object.assign(document.createElement('canvas'), AREA).getContext('2d')!;
    this.#small = canvas().getContext('2d')!;
    this.#blurred = BLUR.map((radius) => {
      const c = canvas().getContext('2d')!;
      c.filter = `blur(${radius}px)`;
      return c;
    });
  }

  draw(items: Item[], spots: PixelSpot[], pixels: Uint32Array, brightness: number, look: Look): void {
    const c = this.#to;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, AREA.width, AREA.height);
    const photo = look.photo / 100;
    c.fillStyle = photo < 0 ? `rgba(255,255,255,${-photo * 0.85})` : `rgba(4,6,12,${photo * 0.95})`;
    c.fillRect(0, 0, AREA.width, AREA.height);
    const [i, s, e] = this.#stillOf ?? [];
    if (i !== items || s !== spots || e !== look.emphasize) {
      this.#still.clearRect(0, 0, AREA.width, AREA.height);
      this.#bodies(items, look.emphasize, spots.length > 0);
      this.#stillOf = [items, spots, look.emphasize];
    }
    c.drawImage(this.#still.canvas, 0, 0);
    const colors = spots.map((_, i) => screenColor(pixels[i] ?? 0, brightness));
    if (look.glow > 0) this.#glow(spots, colors, look.glow / 100);
    this.#leds(spots, colors);
  }

  /** The strip itself: dark LEDs stay visible on any photo (SIM-18) */
  #bodies(items: Item[], emphasize: boolean, each: boolean): void {
    const c = this.#still;
    c.lineCap = c.lineJoin = 'round';
    const shapes = items.flatMap((i): { points: Pt[]; matrix: boolean }[] => {
      if (isStrip(i) && housingOf(i)) return [];
      if (isStrip(i)) return i.sections.map((s) => ({ points: outline(s), matrix: false }));
      return panelBoxes(i).map((box) => {
        const c = corners(box);
        return { points: [...c, c[0]], matrix: true };
      });
    });
    for (const { points, matrix } of shapes) {
      trace(c, points);
      if (matrix) {
        c.fillStyle = 'rgba(16,19,26,.6)';
        c.fill();
      }
      c.lineWidth = (matrix ? 4 : 11) + (emphasize ? 2 : 0);
      c.strokeStyle = `rgba(0,0,0,${emphasize ? 0.45 : 0.25})`;
      c.stroke();
      c.lineWidth = (matrix ? 1.5 : 9) + (emphasize ? 1 : 0);
      c.strokeStyle = `rgba(228,232,240,${emphasize ? 0.5 : 0.2})`;
      c.stroke();
    }
    for (const i of items) {
      const form = isStrip(i) && housingOf(i);
      if (!form) continue;
      c.globalAlpha = emphasize ? 1 : 0.6;
      for (const s of i.sections) this.#cable(outline(s), form, emphasize);
      if (each) this.#housings(i, form);
      c.globalAlpha = 1;
    }
  }

  #cable(points: Pt[], form: Housing, emphasize: boolean): void {
    const c = this.#still;
    trace(c, points);
    for (const [color, width] of [[`rgba(228,232,240,${emphasize ? 0.55 : 0.2})`, 7] as const, ...CABLES[form]]) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    }
  }

  /** What holds the LEDs: dark body of a string, collar of a through-hole LED, sealed block with two ears */
  #housings(strip: Strip, form: Housing): void {
    const c = this.#still;
    const { radius: r, bodies } = housings(strip, form);
    c.beginPath();
    for (const { at, up } of bodies) {
      const [x, y] = at;
      const [ux, uy] = up;
      if (form === 'string') {
        // from the dome to the cable, a little narrower than the dome
        const w = r * 0.85;
        const d = 2 * r;
        c.moveTo(x + uy * w, y - ux * w);
        c.lineTo(x - uy * w, y + ux * w);
        c.lineTo(x - uy * w - ux * d, y + ux * w - uy * d);
        c.lineTo(x + uy * w - ux * d, y - ux * w - uy * d);
        c.closePath();
      } else dot(c, at, r * (form === 'single' ? 1.2 : 1));
      if (form !== 'pixel') continue;
      for (const side of [-1, 1]) dot(c, [x + side * (ux - uy) * r * 0.75, y + side * (uy + ux) * r * 0.75], r * 0.28);
    }
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(228,232,240,.5)';
    c.stroke();
    c.fillStyle = '#2b3036';
    c.fill();
    if (form !== 'pixel') return;
    // clear cover
    c.beginPath();
    for (const { at } of bodies) dot(c, at, r * 0.85);
    c.fillStyle = '#4a5058';
    c.fill();
  }

  #glow(spots: PixelSpot[], colors: (Rgb | null)[], strength: number): void {
    const s = this.#small;
    s.clearRect(0, 0, SMALL.width, SMALL.height);
    // neighbours cover each other instead of adding up, which would turn orange into yellow
    spots.forEach(({ points, lines }, i) => {
      const color = colors[i];
      if (!color) return;
      s.fillStyle = glowColor(color);
      const from = lines ? [points[0]!, points[points.length >> 1]!] : points;
      for (const [x, y] of from) {
        s.clearRect(x / SCALE - 1, y / SCALE - 1, 2, 2);
        s.fillRect(x / SCALE - 1, y / SCALE - 1, 2, 2);
      }
    });
    const c = this.#to;
    c.globalCompositeOperation = 'lighter';
    this.#blurred.forEach((b, i) => {
      b.clearRect(0, 0, SMALL.width, SMALL.height);
      b.drawImage(s.canvas, 0, 0);
      c.globalAlpha = i ? strength : strength * 0.8;
      c.drawImage(b.canvas, 0, 0, AREA.width, AREA.height);
    });
    c.globalAlpha = 1;
  }

  #leds(spots: PixelSpot[], colors: (Rgb | null)[]): void {
    const c = this.#to;
    c.globalCompositeOperation = 'source-over';
    spots.forEach((spot, i) => {
      const { points, lines, radius, matrix, housing } = spot;
      const on = colors[i] ?? null;
      const color = ledColor(on, housing ? OFF_DOME : matrix ? OFF_MATRIX : OFF_STRIP);
      if (lines) {
        c.strokeStyle = color;
        c.lineWidth = radius * 2;
        for (const l of lines) {
          trace(c, l);
          c.stroke();
        }
        return;
      }
      this.#dots(points, radius, color);
      // the chip shines through the milky dome
      if (on && housing && housing !== 'pixel' && radius > 4) this.#dots(points, radius * 0.4, ledColor(paler(on), OFF_DOME));
    });
  }

  #dots(points: Pt[], radius: number, color: string): void {
    const c = this.#to;
    c.fillStyle = color;
    c.beginPath();
    for (const p of points) dot(c, p, radius);
    c.fill();
  }
}
