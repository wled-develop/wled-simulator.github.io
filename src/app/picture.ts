import { AREA } from '../core/model';

/** Longest side of a photo in the browser, in project files and later in shared links (concept, SIM-63) */
const MAX_SIDE = 1600;

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  return [c, c.getContext('2d')!];
}

let latest = 0;
/** For slow steps: tells later whether nothing newer has been started in the meantime */
export function begin(): () => boolean {
  const own = ++latest;
  return () => own === latest;
}

export async function readPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    return await shrinkPhoto(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Makes a photo smaller. Drawing it anew also drops the place and all other metadata. */
export async function shrinkPhoto(url: string): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const [c, to] = canvas(Math.max(1, Math.round(img.naturalWidth * scale)), Math.max(1, Math.round(img.naturalHeight * scale)));
  // JPEG has no transparency
  to.fillStyle = '#fff';
  to.fillRect(0, 0, c.width, c.height);
  to.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/** Photo and light as shown on the page, without the drawing aids (SIM-64) */
export async function viewAsPng(photo: HTMLImageElement, light: HTMLCanvasElement): Promise<Blob> {
  await photo.decode();
  const [c, to] = canvas(AREA.width, AREA.height);
  // like "object-fit: cover"
  const scale = Math.max(AREA.width / photo.naturalWidth, AREA.height / photo.naturalHeight);
  const [w, h] = [photo.naturalWidth * scale, photo.naturalHeight * scale];
  to.drawImage(photo, (AREA.width - w) / 2, (AREA.height - h) / 2, w, h);
  to.drawImage(light, 0, 0);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'));
}

export function download(content: Blob, extension: string): void {
  const d = new Date();
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const url = URL.createObjectURL(content);
  Object.assign(document.createElement('a'), { href: url, download: `wled-simulator-${day}.${extension}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // iOS asks the visitor first
}
