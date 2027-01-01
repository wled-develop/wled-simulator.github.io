import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isMatrix, isStrip, ledType, matrixSize, type Item, type Matrix } from '../../core/model';
import {
  COLOR_ORDERS,
  layout,
  lines,
  MAX_OUTPUTS,
  MAX_PER_OUTPUT,
  MAX_START,
  maxOutputs,
  openPoints,
  outputs,
  panelRows,
  segmentCount,
  withOutputs,
  withPins,
} from '../../core/wled';
import type { Simulation } from '../../engine/simulation';
import { ImportNotes } from '../ProjectMenu';
import { useApp } from '../store';
import { useNumber } from '../useNumber';
import { Field, NumberInput } from './fields';
import { MatrixWiring } from './MatrixWiring';

/** MAX_NUM_SEGMENTS (FX.h) of an ESP8266 and of an ESP32 without extra memory */
const SMALL_SEGMENTS = 16;
const PLAIN_SEGMENTS = 32;

const names = (items: Item[]) => items.map((i) => i.name).join(', ');

function Setup({ item, n }: { item: Item; n: number }) {
  const { t } = useTranslation();
  const update = useApp((s) => s.update);
  const all = lines(item);
  const pin = (text: string, key: 'gpio' | 'clockGpio', line: number) => {
    const label = all.length > 1 ? t('export.output', { n: line + 1, text }) : text;
    const set = (v: number | null) => update(item.id, (i) => withPins(i, line, { [key]: v }), `${key}-${item.id}-${line}`);
    return (
      <div className="col">
        <Field label={label}>
          <NumberInput
            integer
            value={all[line]![key]}
            min={0}
            max={48}
            placeholder={t('export.pinExample')}
            onChange={set}
            onClear={() => set(null)}
          />
        </Field>
      </div>
    );
  };
  const clock = ledType(item.type).clock;
  return (
    <fieldset className="border rounded px-2 pb-1 mb-2">
      <legend className="float-none w-auto fs-6 fw-semibold px-1 mb-0">
        {n} · {item.name}
      </legend>
      <div className="row g-2 align-items-end">
        {pin(t('export.pin'), 'gpio', 0)}
        {clock && pin(t('export.clockPin'), 'clockGpio', 0)}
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
      {all.slice(1).map((_, k) => (
        <div key={k} className="row g-2 align-items-end">
          {pin(t('export.pin'), 'gpio', k + 1)}
          {clock && pin(t('export.clockPin'), 'clockGpio', k + 1)}
        </div>
      ))}
      {isMatrix(item) && (
        <>
          <Field label={t('export.outputs')}>
            <NumberInput
              integer
              value={all.length}
              min={1}
              max={maxOutputs(item)}
              onChange={(v) => update(item.id, (i) => withOutputs(i as Matrix, v), `outputs-${item.id}`)}
            />
          </Field>
          <MatrixWiring matrix={item} />
        </>
      )}
    </fieldset>
  );
}

/** Values for WLED's settings pages; the labels are the English ones from WLED on purpose */
function Values({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const format = useNumber();
  const field = layout(items);
  const rows = outputs(items);
  const matrices = items.filter(isMatrix);
  const all = panelRows(items);
  const firstStrip = field.parts.find((p) => isStrip(p.item));
  return (
    <>
      <p className="small mb-1">Config → LED &amp; Hardware:</p>
      {field.gap > 0 && firstStrip && (
        <p className="alert alert-info py-2 small" data-testid="gap">
          {t('export.gap', { width: field.width, height: field.height, gap: format(field.gap), start: firstStrip.start })}
        </p>
      )}
      {field.gap > 0 && rows.some((o) => o.start > MAX_START) && (
        <p className="alert alert-danger py-2 small" data-testid="start-limit">
          {t('export.startLimit', { max: MAX_START })}
        </p>
      )}
      {rows.map((o) => (
        <table key={`${o.id}-${o.line}`} className="table table-sm small mb-2" data-testid="output">
          <caption className="caption-top fw-semibold py-1 text-body">{o.name}</caption>
          <tbody>
            {(
              [
                ['LED type', o.type],
                ['Color Order', o.colorOrder],
                ['Start', o.start],
                ['Length', o.length],
                ['Data GPIO', o.gpio ?? t('export.missing')],
                ...(o.clock ? [['Clock GPIO', o.clockGpio ?? t('export.missing')]] : []),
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
      {matrices.length > 0 && (
        <>
          <p className="small mb-1">Config → 2D Configuration:</p>
          {all.length > 1 && (
            <p className="small mb-1" data-testid="panel-total">
              Number of panels: {all.length}
            </p>
          )}
          {matrices.map((m) => {
            const own = all.filter((p) => p.id === m.id);
            return (
              <table key={m.id} className="table table-sm small" data-testid="matrix-values">
                {all.length > 1 && (
                  <caption className="caption-top fw-semibold py-1 text-body">
                    {m.name} ({matrixSize(m).join(' × ')})
                  </caption>
                )}
                <tbody>
                  {[
                    ['Dimensions (WxH)', `${m.cols} × ${m.rows}`],
                    ['1st LED', `${own[0]!.panel.b ? 'Bottom' : 'Top'} / ${own[0]!.panel.r ? 'Right' : 'Left'}`],
                    ['Orientation', m.vertical ? 'Vertical' : 'Horizontal'],
                    ['Serpentine', m.serpentine ? t('export.on') : t('export.off')],
                    ...(all.length > 1 ? own.map((p) => [`Panel ${p.n}: Offset X / Y`, `${p.panel.x} / ${p.panel.y}`]) : []),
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
            );
          })}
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
  const { noPin, samePin, tooLong, outputs: count } = openPoints(items);
  const longStrips = tooLong.filter(isStrip);
  const longMatrix = tooLong.filter((i) => !isStrip(i));
  const segments = segmentCount(items);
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
        {longMatrix.length > 0 && (
          <p className="alert alert-danger py-2 small">
            {t('export.bigMatrix', { names: names(longMatrix), max: format(MAX_PER_OUTPUT) })}
          </p>
        )}
        {count > MAX_OUTPUTS && <p className="alert alert-danger py-2 small">{t('export.tooMany', { count, max: MAX_OUTPUTS })}</p>}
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
          {segments > SMALL_SEGMENTS && (
            <p className="alert alert-warning py-2 small" data-testid="segment-limit">
              {t('export.segments', { count: segments, small: SMALL_SEGMENTS, medium: PLAIN_SEGMENTS })}
            </p>
          )}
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
