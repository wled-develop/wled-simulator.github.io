import type { TFunction } from 'i18next';
import type { Item } from '../core/model';
import { exampleItems, type Scene } from '../core/examples';
import { loadSaved, startAutosave } from './autosave';
import { useApp } from './store';

export const example = (scene: Scene, t: TFunction): Item[] => exampleItems(scene, (key) => t(`example.part.${key}`));

/** Continues with the project of the last visit, otherwise with the example. Runs at once unless reduced motion is preferred. */
export function start(t: TFunction): void {
  const saved = loadSaved();
  useApp.setState({
    ...(saved === null || saved === 'unreadable' ? { items: example('living', t), unreadable: saved !== null } : saved),
    running: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  startAutosave();
}
