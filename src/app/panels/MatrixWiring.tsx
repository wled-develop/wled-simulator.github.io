import { useTranslation } from 'react-i18next';
import type { Matrix } from '../../core/model';
import { useApp } from '../store';
import { Field } from './fields';

/** First LED, direction and zigzag, as WLED asks for them under "2D Configuration" (SIM-07) */
export function MatrixWiring({ matrix }: { matrix: Matrix }) {
  const { t } = useTranslation();
  const update = useApp((s) => s.update);
  const set = (next: Partial<Matrix>) => update(matrix.id, (i) => ({ ...i, ...next }) as Matrix);
  return (
    <>
      <Field label={t('matrix.first')}>
        <select className="form-select form-select-sm" value={matrix.firstLed} onChange={(e) => set({ firstLed: Number(e.target.value) })}>
          {['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((c, i) => (
            <option key={c} value={i}>
              {t(`corner.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('matrix.direction')}>
        <select
          className="form-select form-select-sm"
          value={String(matrix.vertical)}
          onChange={(e) => set({ vertical: e.target.value === 'true' })}
        >
          <option value="false">{t('matrix.horizontal')}</option>
          <option value="true">{t('matrix.vertical')}</option>
        </select>
      </Field>
      <Field label={t('matrix.next')}>
        <select
          className="form-select form-select-sm"
          value={String(matrix.serpentine)}
          onChange={(e) => set({ serpentine: e.target.value === 'true' })}
        >
          <option value="true">{t('matrix.zigzag')}</option>
          <option value="false">{t('matrix.same')}</option>
        </select>
      </Field>
    </>
  );
}
