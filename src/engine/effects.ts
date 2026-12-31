/** Effect description as stored in WLED: "Name@sliders;colours;palette;flags;defaults" (kno.wled.ge, effect metadata). */
export interface Effect {
  id: number;
  name: string;
  /** labels of speed, intensity, custom 1-3 and options 1-3; "" = not used, "!" = WLED's default label */
  controls: string[];
  /** labels of the up to three colours; "" = not used, "!" = WLED's default label */
  colors: string[];
  /** uses the colour palette */
  palette: boolean;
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
  const [controls = '', colors = '', palette = '', flags = ''] = meta.split(';');
  const described = data.includes('@');
  const twoD = flags.includes('2');
  return {
    id,
    name,
    controls: described ? controls.split(',') : ['!', '!'],
    colors: described ? colors.split(',') : ['!', '!', '!'],
    palette: !described || palette !== '',
    strip: !twoD || /[01]/.test(flags),
    matrix: twoD,
    audio: /[vf]/.test(flags),
  };
}
