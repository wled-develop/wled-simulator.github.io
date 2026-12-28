/** Effect description as stored in WLED: "Name@sliders;colours;palette;flags;defaults" (kno.wled.ge, effect metadata). */
export interface Effect {
  id: number;
  name: string;
  /** labels of speed, intensity, custom 1-3 and options 1-3; "" = not used, "!" = WLED's default label */
  controls: string[];
  /** usable on a strip (1D) */
  strip: boolean;
  /** made for a matrix (2D) */
  matrix: boolean;
  /** reacts to sound */
  audio: boolean;
}

const RESERVED = 'RSVD';

/** null for gaps in the effect list */
export function parseEffect(id: number, data: string): Effect | null {
  const [name, meta = ''] = data.split('@');
  if (!name || name === RESERVED) return null;
  const [controls = '', , , flags = ''] = meta.split(';');
  const twoD = flags.includes('2');
  return {
    id,
    name,
    controls: data.includes('@') ? controls.split(',') : ['!', '!'],
    strip: !twoD || /[01]/.test(flags),
    matrix: twoD,
    audio: /[vf]/.test(flags),
  };
}
