import type { TFunction } from 'i18next';
import type { Item } from '../core/model';
import { sampleItems } from '../core/sample';
import { loadSaved, startAutosave } from './autosave';
import { useApp } from './store';

export const sample = (t: TFunction): Item[] =>
  sampleItems({ matrix: t('sample.matrix'), tv: t('sample.tv'), ceiling: t('sample.ceiling'), sideboard: t('sample.sideboard') });

/** Continues with the project of the last visit, otherwise with the example. Runs at once unless reduced motion is preferred. */
export function start(t: TFunction): void {
  useApp.setState({
    ...(loadSaved() ?? { items: sample(t) }),
    running: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  startAutosave();
}
