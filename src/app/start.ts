import type { TFunction } from 'i18next';
import { sampleItems } from '../core/sample';
import { useApp } from './store';

/** First visit: the example runs at once, except for visitors who prefer reduced motion. */
export function startWithSample(t: TFunction): void {
  useApp.setState({
    items: sampleItems({ matrix: t('sample.matrix'), tv: t('sample.tv'), ceiling: t('sample.ceiling'), sideboard: t('sample.sideboard') }),
    running: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
}
