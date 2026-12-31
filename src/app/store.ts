import { create } from 'zustand';
import { NOTHING, type Selection } from '../core/edit';
import type { ImportNote } from '../core/import';
import { followScale, type Scale } from '../core/scale';
import { inWledOrder, type Item, type Project, type Settings, type Shape } from '../core/model';

export type Step = 'draw' | 'effects' | 'export';
export type Tool = 'select' | Shape | 'matrix' | 'scale';
export const STEPS: Step[] = ['draw', 'effects', 'export'];

const HISTORY = 50;
/** Changes with the same key within this time are one step for "undo" (typing, sliders) */
const MERGE_MS = 1000;

/** What "undo" brings back */
export interface Snapshot extends Project {
  /** own photo as data URL, null = sample room */
  photo: string | null;
  /** known distance in the photo (SIM-06) */
  scale: Scale | null;
  /** what the last import from WLED could not take over; belongs to the drawing */
  importNotes: ImportNote[];
  /** only in steps that replaced the view too (opening a file) */
  photoLevel?: number;
  glow?: number;
}

interface AppState extends Snapshot {
  past: Snapshot[];
  future: Snapshot[];
  /** key of the last change; changes of one drag ("drag...") are always merged */
  lastKey: string | null;
  lastAt: number;

  selection: Selection;
  step: Step;
  tool: Tool;
  /** the next shape is added to the selected strip */
  append: boolean;
  running: boolean;
  photoLevel: number;
  glow: number;
  /** the browser could not store the last change */
  unsaved: boolean;
  /** the project of the last visit could not be read */
  unreadable: boolean;

  change: (next: Partial<Snapshot>, key?: string) => void;
  /** takes back the running drag without a trace */
  cancel: (key: string) => void;
  update: (id: number, fn: (item: Item) => Item, key?: string) => void;
  undo: () => void;
  redo: () => void;
  select: (selection: Selection) => void;
  setStep: (step: Step) => void;
  setTool: (tool: Tool, append?: boolean) => void;
  /** effect settings of parts that have none yet; not a step for "undo" */
  fillSettings: (defaults: (effect: number, current: Settings) => Settings) => void;
}

/** The present state, to come back to it from "next" */
const snapshot = (s: AppState, next: Partial<Snapshot>): Snapshot => ({
  items: s.items,
  brightness: s.brightness,
  photo: s.photo,
  scale: s.scale,
  importNotes: s.importNotes,
  ...(next.photoLevel === undefined ? {} : { photoLevel: s.photoLevel, glow: s.glow }),
});
const existing = (s: Selection, items: Item[]): Selection => ({ ids: s.ids.filter((id) => items.some((i) => i.id === id)), section: null });

export const useApp = create<AppState>()((set, get) => ({
  items: [],
  brightness: 200,
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  selection: NOTHING,
  step: 'draw',
  tool: 'select',
  append: false,
  running: true,
  photo: null,
  scale: null,
  importNotes: [],
  photoLevel: 35,
  glow: 60,
  unsaved: false,
  unreadable: false,

  change: (next, key) => {
    const s = get();
    const now = Date.now();
    // another photo has another scale
    const scale = next.scale !== undefined ? next.scale : next.photo === undefined || next.photo === s.photo ? s.scale : null;
    const merge = key !== undefined && key === s.lastKey && (key.startsWith('drag') || now - s.lastAt < MERGE_MS);
    set({
      ...next,
      scale,
      items: followScale(next.items ? inWledOrder(next.items) : s.items, scale),
      past: merge ? s.past : [...s.past, snapshot(s, next)].slice(-HISTORY),
      future: [],
      lastKey: key ?? null,
      lastAt: now,
    });
  },
  cancel: (key) => {
    const { lastKey, past } = get();
    if (lastKey === key && past.length) set({ ...past.at(-1)!, past: past.slice(0, -1), lastKey: null });
  },
  update: (id, fn, key) => get().change({ items: get().items.map((i) => (i.id === id ? fn(i) : i)) }, key),
  undo: () => {
    const s = get();
    const last = s.past.at(-1);
    if (!last) return;
    set({
      ...last,
      past: s.past.slice(0, -1),
      future: [snapshot(s, last), ...s.future],
      lastKey: null,
      selection: existing(s.selection, last.items),
    });
  },
  redo: () => {
    const s = get();
    const [next, ...future] = s.future;
    if (!next) return;
    set({ ...next, past: [...s.past, snapshot(s, next)], future, lastKey: null, selection: existing(s.selection, next.items) });
  },
  select: (selection) => set({ selection }),
  setStep: (step) =>
    set(({ selection }) => ({ step, tool: 'select', append: false, selection: { ids: selection.ids.slice(0, 1), section: null } })),
  setTool: (tool, append = false) => set({ tool, append }),
  fillSettings: (defaults) => {
    const { items } = get();
    if (items.every((i) => 'sx' in i.settings)) return;
    set({ items: items.map((i) => ('sx' in i.settings ? i : { ...i, settings: defaults(i.effect, i.settings) })) });
  },
}));

/** "Strip 5": the first number from the usual one on that is not taken */
export function freeName(items: Item[], name: (n: number) => string): string {
  let n = items.length + 1;
  while (items.some((i) => i.name === name(n))) n++;
  return name(n);
}
export const nextId = (items: Item[]): number => Math.max(0, ...items.map((i) => i.id)) + 1;
/** the selected part if it is exactly one */
export const useSelected = (): Item | undefined =>
  useApp((s) => (s.selection.ids.length === 1 ? s.items.find((i) => i.id === s.selection.ids[0]) : undefined));
