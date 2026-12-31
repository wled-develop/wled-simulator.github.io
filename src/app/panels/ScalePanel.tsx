import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { isMeasurable, MAX_LENGTH, measured, MIN_LENGTH, perMetre } from '../../core/scale';
import { useApp } from '../store';
import { Field, NumberInput } from './fields';

/** Mark a known distance in the photo and enter its length (SIM-06) */
export function ScalePanel() {
  const { t } = useTranslation();
  const { items, scale, lastKey, change, setTool } = useApp();
  const field = useRef<HTMLDivElement>(null);
  const missing = scale !== null && scale.length === null;

  // the line is drawn: the length comes next, without another click
  useEffect(() => {
    if (!missing) return;
    const focus = () => field.current?.querySelector('input')?.focus();
    addEventListener('pointerup', focus, { once: true });
    return () => removeEventListener('pointerup', focus);
  }, [missing, lastKey]);

  return (
    <>
      <h2 className="h6">{t('scale.title')}</h2>
      {scale === null ? (
        <p>{t('scale.draw')}</p>
      ) : (
        <div ref={field}>
          <Field label={t('scale.length')}>
            <NumberInput
              value={scale.length}
              min={MIN_LENGTH}
              max={MAX_LENGTH}
              onChange={(length) => change({ scale: { ...scale, length } }, 'scale-length')}
            />
          </Field>
        </div>
      )}
      {perMetre(scale) !== null && <p className="small mb-2">{t('scale.works')}</p>}
      <p className="small text-body-secondary">{t('scale.flat')}</p>
      <div className="d-flex flex-wrap gap-2">
        {perMetre(scale) !== null && items.some((i) => isMeasurable(i)) && (
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => change({ items: items.map((i) => measured(i)) })}
          >
            {t('scale.all')}
          </button>
        )}
        {scale && (
          <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => change({ scale: null })}>
            {t('scale.remove')}
          </button>
        )}
        <button type="button" className="btn btn-primary btn-sm ms-auto" onClick={() => setTool('select')}>
          {t('scale.done')}
        </button>
      </div>
    </>
  );
}
