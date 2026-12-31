import { useTranslation } from 'react-i18next';
import { panelCount, startingAt, type Matrix, type Wiring } from '../../core/model';
import { useApp } from '../store';
import { Field } from './fields';

/** First corner, direction and zigzag, as WLED asks for them under "2D Configuration" */
function WiringFields({ texts, wiring, onChange }: { texts: 'matrix' | 'panels'; wiring: Wiring; onChange: (w: Wiring) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t(`${texts}.first`)}>
        <select
          className="form-select form-select-sm"
          value={wiring.first}
          onChange={(e) => onChange({ ...wiring, first: Number(e.target.value) })}
        >
          {['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((c, i) => (
            <option key={c} value={i}>
              {t(`corner.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t(`${texts}.direction`)}>
        <select
          className="form-select form-select-sm"
          value={String(wiring.vertical)}
          onChange={(e) => onChange({ ...wiring, vertical: e.target.value === 'true' })}
        >
          <option value="false">{t(`${texts}.horizontal`)}</option>
          <option value="true">{t(`${texts}.vertical`)}</option>
        </select>
      </Field>
      <Field label={t(`${texts}.next`)}>
        <select
          className="form-select form-select-sm"
          value={String(wiring.serpentine)}
          onChange={(e) => onChange({ ...wiring, serpentine: e.target.value === 'true' })}
        >
          <option value="true">{t('matrix.zigzag')}</option>
          <option value="false">{t('matrix.same')}</option>
        </select>
      </Field>
    </>
  );
}

/** Way of the data inside each panel and, if there are several, from panel to panel (SIM-07) */
export function MatrixWiring({ matrix }: { matrix: Matrix }) {
  const { t } = useTranslation();
  const update = useApp((s) => s.update);
  const several = panelCount(matrix) > 1;
  const set = (fn: (m: Matrix) => Matrix) => update(matrix.id, (i) => fn(i as Matrix));
  return (
    <>
      {several && <h4 className="small fw-bold text-body mt-3 mb-1">{t('panels.inside')}</h4>}
      <WiringFields
        texts="matrix"
        wiring={{ first: matrix.firstLed, vertical: matrix.vertical, serpentine: matrix.serpentine }}
        onChange={({ first, vertical, serpentine }) =>
          set((m) => ({ ...(several ? { ...m, firstLed: first } : startingAt(m, first)), vertical, serpentine }))
        }
      />
      {several && (
        <>
          <h4 className="small fw-bold text-body mt-3 mb-1">{t('panels.between')}</h4>
          <WiringFields
            texts="panels"
            wiring={matrix.panels}
            onChange={(wiring) => set((m) => ({ ...m, panels: { ...m.panels, ...wiring } }))}
          />
        </>
      )}
    </>
  );
}
