import { readProject, writeProject, type SavedProject } from '../core/project';
import { DEFAULT_VERSION } from '../engine/versions';
import { useApp } from './store';

const PROJECT = 'wled-simulator-project';
/** apart from the project, so that not every small change writes the whole photo again */
const PHOTO = 'wled-simulator-photo';
const WAIT_MS = 500;

/** The project of the last visit, null if there is none */
export function loadSaved(): SavedProject | null {
  try {
    const json = localStorage.getItem(PROJECT);
    if (!json) return null;
    const read = readProject(JSON.stringify({ ...(JSON.parse(json) as object), photo: localStorage.getItem(PHOTO) }));
    return 'project' in read ? read.project : null;
  } catch {
    return null; // storage blocked or damaged
  }
}

/** Saves after every change (SIM-60). The untouched example is not saved. Returns a function that ends it. */
export function startAutosave(): () => void {
  const begin = useApp.getState();
  let photo = begin.photo;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    const s = useApp.getState();
    try {
      if (s.photo !== photo) {
        if (s.photo) localStorage.setItem(PHOTO, s.photo);
        else localStorage.removeItem(PHOTO);
        photo = s.photo;
      }
      localStorage.setItem(PROJECT, writeProject({ ...s, photo: null }, DEFAULT_VERSION));
      if (s.unsaved) useApp.setState({ unsaved: false });
    } catch {
      if (!s.unsaved) useApp.setState({ unsaved: true });
    }
  };
  const stop = useApp.subscribe((s, before) => {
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
  addEventListener('pagehide', leave);
  return () => {
    clearTimeout(timer);
    removeEventListener('pagehide', leave);
    stop();
  };
}
