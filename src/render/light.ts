import { corners, outline, panelBoxes } from '../core/geometry';
import { housingOf, type Housing, type PixelSpot } from '../core/leds';
import { AREA, isStrip, type Item, type Pt } from '../core/model';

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
/** milky domes and the clear cover of sealed blocks */
const OFF_DOME: Rgb = [112, 117, 124];
const OFF_COVER: Rgb = [62, 67, 74];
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
/** three LEDs in a sealed block */
const TRIANGLE = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6].map((a): Pt => [Math.cos(a) * 0.4, Math.sin(a) * 0.4]);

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

/** Draws the light on top of the photo. */
export class LightRenderer {
  readonly #to: Context;
  readonly #small: Context;
  readonly #blurred: Context[];

  constructor(target: HTMLCanvasElement) {
    this.#to = target.getContext('2d')!;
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
    this.#bodies(items, look.emphasize);
    this.#housings(spots, look.emphasize);
    const colors = spots.map((_, i) => screenColor(pixels[i] ?? 0, brightness));
    if (look.glow > 0) this.#glow(spots, colors, look.glow / 100);
    this.#leds(spots, colors);
  }

  /** The strip itself: dark LEDs stay visible on any photo (SIM-18) */
  #bodies(items: Item[], emphasize: boolean): void {
    const c = this.#to;
    c.lineCap = c.lineJoin = 'round';
    const shapes = items.flatMap((i): { points: Pt[]; matrix: boolean }[] => {
      const housing = isStrip(i) && housingOf(i);
      if (housing) {
        for (const s of i.sections) this.#cable(outline(s), housing, emphasize);
        return [];
      }
      if (isStrip(i)) return i.sections.map((s) => ({ points: outline(s), matrix: false }));
      return panelBoxes(i).map((box) => {
        const c = corners(box);
        return { points: [...c, c[0]], matrix: true };
      });
    });
    for (const { points, matrix } of shapes) {
      this.#trace(points);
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
  }

  #cable(points: Pt[], form: Housing, emphasize: boolean): void {
    const c = this.#to;
    this.#trace(points);
    c.globalAlpha = emphasize ? 1 : 0.6;
    for (const [color, width] of [[`rgba(228,232,240,${emphasize ? 0.55 : 0.2})`, 7] as const, ...CABLES[form]]) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  /** What holds the LEDs: dark body of a string, collar of a through-hole LED, sealed block with two ears */
  #housings(spots: PixelSpot[], emphasize: boolean): void {
    const c = this.#to;
    c.beginPath();
    for (const { points, radius: r, housing } of spots) {
      if (!housing) continue;
      points.forEach(([x, y], i) => {
        const [ux, uy] = housing.up[i]!;
        if (housing.form === 'string') {
          // from the cable to the dome, a little narrower than the dome
          const w = r * 0.85;
          const d = 2 * r;
          c.moveTo(x + uy * w, y - ux * w);
          c.lineTo(x - uy * w, y + ux * w);
          c.lineTo(x - uy * w - ux * d, y + ux * w - uy * d);
          c.lineTo(x + uy * w - ux * d, y - ux * w - uy * d);
          c.closePath();
          return;
        }
        this.#dot(x, y, r * (housing.form === 'single' ? 1.2 : 1));
        if (housing.form === 'single') return;
        for (const side of [-1, 1]) this.#dot(x + side * (ux - uy) * r * 0.75, y + side * (uy + ux) * r * 0.75, r * 0.28);
      });
    }
    c.globalAlpha = emphasize ? 1 : 0.6;
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(228,232,240,.5)';
    c.stroke();
    c.fillStyle = '#2b3036';
    c.fill();
    c.globalAlpha = 1;
  }

  /** Adds a circle to the current path */
  #dot(x: number, y: number, radius: number): void {
    this.#to.moveTo(x + radius, y);
    this.#to.arc(x, y, radius, 0, 7);
  }

  #dots(points: Pt[], radius: number, color: string): void {
    this.#to.fillStyle = color;
    this.#to.beginPath();
    for (const [x, y] of points) this.#dot(x, y, radius);
    this.#to.fill();
  }

  /** The lit part of LEDs in housings */
  #housed({ points, radius: r, housing }: PixelSpot, on: Rgb | null): void {
    if (housing!.form !== 'pixel') {
      this.#dots(points, r, ledColor(on, OFF_DOME));
      // the chip shines through the milky dome
      if (on) this.#dots(points, r * 0.4, ledColor(on.map((v) => Math.round(v + (Math.max(...on) - v) * 0.4)) as Rgb, OFF_DOME));
      return;
    }
    this.#dots(points, r * 0.82, ledColor(on && (on.map((v) => Math.round(v * 0.6)) as Rgb), OFF_COVER));
    const leds = points.flatMap(([x, y]) => TRIANGLE.map(([dx, dy]): Pt => [x + dx * r, y + dy * r]));
    this.#dots(leds, r * 0.27, ledColor(on, OFF_DOME));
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
      const { points, lines, radius, matrix } = spot;
      if (spot.housing) return this.#housed(spot, colors[i] ?? null);
      const color = ledColor(colors[i] ?? null, matrix ? OFF_MATRIX : OFF_STRIP);
      if (lines) {
        c.strokeStyle = color;
        c.lineWidth = radius * 2;
        for (const l of lines) {
          this.#trace(l);
          c.stroke();
        }
        return;
      }
      this.#dots(points, radius, color);
    });
  }

  #trace(points: Pt[]): void {
    this.#to.beginPath();
    points.forEach(([x, y], i) => (i ? this.#to.lineTo(x, y) : this.#to.moveTo(x, y)));
  }
}
