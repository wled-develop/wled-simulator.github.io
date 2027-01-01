import { isStrip } from '../core/model';
import { writeProject, type SavedProject } from '../core/project';
import { DEFAULT_VERSION } from '../engine/versions';

/** our server; what it accepts is described outside of this public repository */
export const SHARE_URL = 'https://wled-api.myhome-control.de/wled-simulator/share.php';
/** public repository with the shared projects */
export const STORE_URL = 'https://raw.githubusercontent.com/wled-development/wled-simulator-store/main';
/** larger projects are refused */
const MAX_BYTES = 4_000_000;
const TIMEOUT_MS = 60_000;

const PARAMETER = 'link';

export const isShareId = (v: string): boolean => /^\d{14}[A-Za-z0-9]{10}$/.test(v);

export type ShareError = 'failed' | 'busy' | 'tooBig';

/**
 * What gets into the link. The own photo only if the visitor wants it (SIM-63); notes of a WLED import never (SIM-54),
 * nor the pixel counts it keeps for editing: the server refuses fields it does not know.
 */
export function sharedProject(p: SavedProject, withPhoto: boolean): string {
  const dropped = p.photo !== null && !withPhoto;
  // the scale belongs to the photo
  const items = p.items.map((i) => {
    if (!isStrip(i)) return i;
    const strip = { ...i };
    delete strip.devicePixels;
    return strip;
  });
  return writeProject({ ...p, items, importNotes: [], ...(dropped ? { photo: null, scale: null } : {}) }, DEFAULT_VERSION);
}

/** AbortSignal.timeout() is missing in Safari before 16 */
function timeout(): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(), TIMEOUT_MS);
  return c.signal;
}

/** Stores a project publicly and returns its id */
export async function upload(json: string): Promise<{ id: string } | { error: ShareError }> {
  const body = new Blob([json], { type: 'application/json' });
  if (body.size > MAX_BYTES) return { error: 'tooBig' };
  try {
    const r = await fetch(SHARE_URL, { method: 'POST', body, signal: timeout() });
    if (r.status === 429) return { error: 'busy' };
    if (r.status === 413) return { error: 'tooBig' };
    const id = r.ok ? (await r.text()).trim() : '';
    return isShareId(id) ? { id } : { error: 'failed' };
  } catch {
    return { error: 'failed' };
  }
}

export const shareLink = (id: string): string => `${location.origin}${import.meta.env.BASE_URL}?${PARAMETER}=${id}`;

/** The id in the address of the page, null if there is none */
export const linkedId = (): string | null => new URLSearchParams(location.search).get(PARAMETER);

/** From now on the page shows something else than the link */
export function forgetLink(): void {
  const url = new URL(location.href);
  if (!url.searchParams.has(PARAMETER)) return;
  url.searchParams.delete(PARAMETER);
  history.replaceState(history.state, '', url);
}

export async function fetchShared(id: string): Promise<{ json: string } | { error: 'missing' | 'offline' }> {
  if (!isShareId(id)) return { error: 'missing' };
  try {
    const r = await fetch(`${STORE_URL}/${id}.json`, { signal: timeout() });
    if (r.ok) return { json: await r.text() };
    return { error: r.status === 404 ? 'missing' : 'offline' };
  } catch {
    return { error: 'offline' };
  }
}
