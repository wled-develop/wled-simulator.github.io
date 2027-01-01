import { isPhoto, readProject, writeProject, type SavedProject } from '../core/project';
import { DEFAULT_VERSION } from '../engine/versions';
import { forgetLink } from './share';
import { useApp, type Snapshot } from './store';

const PROJECT = 'wled-simulator-project';
/** apart from the project, so that not every small change writes the whole photo again */
const PHOTO = 'wled-simulator-photo';
const UNREADABLE = 'wled-simulator-project-unreadable';
const WAIT_MS = 500;

function store(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** The project of the last visit, null if there is none */
export function loadSaved(): SavedProject | 'unreadable' | null {
  try {
    const json = localStorage.getItem(PROJECT);
    if (!json) return null;
    const read = readProject(json);
    if ('project' in read) {
      const photo = localStorage.getItem(PHOTO);
      return { ...read.project, photo: photo !== null && isPhoto(photo) ? photo : null };
    }
    // kept, because the next change replaces the saved project
    localStorage.setItem(UNREADABLE, json);
    return 'unreadable';
  } catch {
    return null; // storage blocked
  }
}

/** writes a change that is still waiting */
let flush = () => {};
let opening = false;
/** steps for "undo" right after a shared project was opened, until the visitor changes it */
let untouched: Snapshot[] | null = null;

/** Shows a shared project. The visitor's own one stays saved until they change something (SIM-61). */
export function showShared(open: () => void): void {
  flush();
  opening = true;
  try {
    open();
  } finally {
    opening = false;
  }
  untouched = useApp.getState().past;
}

/** Saves after every change (SIM-60). The untouched example is not saved. Returns a function that ends it. */
export function startAutosave(): () => void {
  const begin = useApp.getState();
  /** as stored; undefined = unknown, write it again */
  let photo: string | null | undefined = begin.photo;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    untouched = null;
    forgetLink();
    const s = useApp.getState();
    // apart from each other: a photo that is too big must not keep the drawing from being saved
    const write = (scale: typeof s.scale) => store(PROJECT, writeProject({ ...s, scale, photo: null }, DEFAULT_VERSION));
    let drawing = write(s.scale);
    const picture = s.photo === photo || store(PHOTO, s.photo);
    if (!picture) {
      store(PHOTO, null); // never an old photo with a new drawing
      drawing = write(null); // nor the scale of a photo that will be gone
    }
    photo = picture ? s.photo : undefined;
    const unsaved = !drawing || !picture;
    if (s.unsaved !== unsaved) useApp.setState({ unsaved });
  };
  const stop = useApp.subscribe((s, before) => {
    if (opening) return;
    if (untouched && s.past.length === untouched.length && s.past.at(-1) === untouched.at(-1)) {
      clearTimeout(timer); // a drag that was taken back
      timer = undefined;
      return;
    }
    const view = s.photoLevel !== before.photoLevel || s.glow !== before.glow;
    // "past" and "future" change with every step of the visitor, but not when WLED fills in effect defaults
    const edited = s.past !== before.past || s.future !== before.future || (s.items !== before.items && s.past.length > 0);
    if (!view && !edited) return;
    clearTimeout(timer);
    timer = setTimeout(save, WAIT_MS);
  });
  const leave = () => {
    if (timer !== undefined) save();
  };
  // another tab replaced the photo: write the own one again together with the own drawing
  const other = (e: StorageEvent) => {
    if (e.key === PHOTO) photo = e.newValue;
  };
  flush = leave;
  addEventListener('pagehide', leave);
  addEventListener('storage', other);
  return () => {
    clearTimeout(timer);
    flush = () => {};
    untouched = null;
    removeEventListener('pagehide', leave);
    removeEventListener('storage', other);
    stop();
  };
}
