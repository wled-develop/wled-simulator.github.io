import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isStrip, ledType, type Item } from '../../core/model';
import { COLOR_ORDERS, matrixOf, MAX_OUTPUTS, MAX_PER_OUTPUT, openPoints, outputs } from '../../core/wled';
import type { Simulation } from '../../engine/simulation';
import { ImportNotes } from '../ProjectMenu';
import { useApp } from '../store';
import { useNumber } from '../useNumber';
import { Field, NumberInput } from './fields';
import { MatrixWiring } from './MatrixWiring';

const names = (items: Item[]) => items.map((i) => i.name).join(', ');

function Setup({ item, n }: { item: Item; n: number }) {
  const { t } = useTranslation();
  const update = useApp((s) => s.update);
  const pin = (label: string, key: 'gpio' | 'clockGpio') => (
    <div className="col">
      <Field label={label}>
        <NumberInput
          integer
          value={item[key]}
          min={0}
          max={48}
          placeholder={t('export.pinExample')}
          onChange={(v) => update(item.id, (i) => ({ ...i, [key]: v }), `${key}-${item.id}`)}
          onClear={() => update(item.id, (i) => ({ ...i, [key]: null }), `${key}-${item.id}`)}
        />
      </Field>
    </div>
  );
  return (
    <fieldset className="border rounded px-2 pb-1 mb-2">
      <legend className="float-none w-auto fs-6 fw-semibold px-1 mb-0">
        {n} · {item.name}
      </legend>
      <div className="row g-2">
        {pin(t('export.pin'), 'gpio')}
        {ledType(item.type).clock && pin(t('export.clockPin'), 'clockGpio')}
        <div className="col">
          <Field label={t('export.colorOrder')}>
            <select
              className="form-select form-select-sm"
              value={item.colorOrder}
              onChange={(e) => update(item.id, (i) => ({ ...i, colorOrder: e.target.value }))}
            >
              {COLOR_ORDERS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </Field>
        </div>
      </div>
      {!isStrip(item) && <MatrixWiring matrix={item} />}
    </fieldset>
  );
}

/** Values for WLED's settings pages; the labels are the English ones from WLED on purpose */
function Values({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const m = matrixOf(items);
  return (
    <>
      <p className="small mb-1">Config → LED &amp; Hardware:</p>
      {outputs(items).map((o) => (
        <table key={o.id} className="table table-sm small mb-2" data-testid="output">
          <caption className="caption-top fw-semibold py-1 text-body">{o.name}</caption>
          <tbody>
            {(
              [
                ['LED type', o.type],
                ['Color Order', o.colorOrder],
                ['Start', o.start],
                ['Length', o.length],
                ['Data GPIO', o.gpio ?? t('export.missing')],
                ...(ledType(items.find((i) => i.id === o.id)!.type).clock ? [['Clock GPIO', o.clockGpio ?? t('export.missing')]] : []),
              ] as [string, string | number][]
            ).map(([k, v]) => (
              <tr key={k}>
                <th scope="row" className="w-50">
                  {k}
                </th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      {m && (
        <>
          <p className="small mb-1">Config → 2D Configuration:</p>
          <table className="table table-sm small" data-testid="matrix-values">
            <tbody>
              {[
                ['Dimensions (WxH)', `${m.cols} × ${m.rows}`],
                ['1st LED', `${m.firstLed > 1 ? 'Bottom' : 'Top'} / ${m.firstLed === 1 || m.firstLed === 2 ? 'Right' : 'Left'}`],
                ['Orientation', m.vertical ? 'Vertical' : 'Horizontal'],
                ['Serpentine', m.serpentine ? t('export.on') : t('export.off')],
              ].map(([k, v]) => (
                <tr key={k}>
                  <th scope="row" className="w-50">
                    {k}
                  </th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

export function ExportPanel({ simulation }: { simulation: Simulation | null }) {
  const { t } = useTranslation();
  const format = useNumber();
  const items = useApp((s) => s.items);
  const importNotes = useApp((s) => s.importNotes);
  const [copied, setCopied] = useState<boolean | null>(null);
  if (!items.length) return <p className="mb-0">{t('panel.empty')}</p>;
  const { noPin, samePin, tooLong, tooMany } = openPoints(items);
  const longStrips = tooLong.filter(isStrip);
  const longMatrix = tooLong.filter((i) => !isStrip(i));
  const preset = simulation?.preset() ?? null;
  return (
    <>
      {importNotes.length > 0 && (
        <div className="alert alert-warning py-2 small" data-testid="import-warning">
          <p className="mb-1">{t('import.warning')}</p>
          <ImportNotes notes={importNotes} />
        </div>
      )}
      <h2 className="h6">{t('export.setupTitle')}</h2>
      <p className="small mb-2">{t('export.setupText')}</p>
      {items.map((i, n) => (
        <Setup key={i.id} item={i} n={n + 1} />
      ))}
      <div role="status">
        {noPin.length > 0 && <p className="alert alert-warning py-2 small">{t('export.noPin', { names: names(noPin) })}</p>}
        {samePin.length > 0 && <p className="alert alert-danger py-2 small">{t('export.samePin', { names: names(samePin) })}</p>}
        {longStrips.length > 0 && (
          <p className="alert alert-danger py-2 small">{t('export.tooLong', { names: names(longStrips), max: format(MAX_PER_OUTPUT) })}</p>
        )}
        {longMatrix.length > 0 && <p className="alert alert-danger py-2 small">{t('export.bigMatrix', { max: format(MAX_PER_OUTPUT) })}</p>}
        {tooMany && <p className="alert alert-danger py-2 small">{t('export.tooMany', { count: items.length, max: MAX_OUTPUTS })}</p>}
      </div>
      <p className="small text-body-secondary">{t('export.colorHint')}</p>
      <h2 className="h6">{t('export.valuesTitle')}</h2>
      <Values items={items} />
      <h2 className="h6">{t('export.presetTitle')}</h2>
      {preset === null ? (
        <p className="alert alert-warning py-2 small mb-0">{t('export.noPreset')}</p>
      ) : (
        <>
          <p className="small mb-1">{t('export.presetText')}</p>
          <textarea
            className="form-control form-control-sm font-monospace mb-2"
            rows={4}
            readOnly
            value={preset}
            aria-label={t('export.presetTitle')}
          />
          <button
            type="button"
            className="btn btn-primary w-100"
            onClick={() =>
              navigator.clipboard.writeText(preset).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {t('export.copy')}
          </button>
          <p className="small mt-1 mb-0" role="status">
            {copied === true && t('export.copied')}
            {copied === false && t('export.copyFailed')}
          </p>
        </>
      )}
    </>
  );
}
