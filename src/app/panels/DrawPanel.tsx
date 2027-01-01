import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { canJoin, flipped, joined, NOTHING, removeSelected, reordered, splitOff, withCorner } from '../../core/edit';
import { dist, isClosed, path } from '../../core/geometry';
import {
  defaultDensity,
  isStrip,
  blockSize,
  ledCount,
  MAX_PER_M,
  pixelsPerM,
  ledType,
  matrixSize,
  panelCount,
  pixelCount,
  setRectSize,
  SHAPES,
  totalLength,
  type Item,
  type Matrix,
  type Section,
  type Strip,
} from '../../core/model';
import { isMeasurable, measured, perMetre } from '../../core/scale';
import { MAX_FIELD, MAX_PANELS } from '../../core/wled';
import { freeName, nextId, useApp, useSelected } from '../store';
import { useNumber } from '../useNumber';
import { TypePicker } from '../components/TypePicker';
import { Field, NumberInput, PartList } from './fields';
import { MatrixWiring } from './MatrixWiring';
import { ScalePanel } from './ScalePanel';
import { CalculatorLink } from './Supply';

const STARTS = ['topLeft', 'top', 'topRight', 'right', 'bottomRight', 'bottom', 'bottomLeft', 'left'];

function SectionRow({ strip, index }: { strip: Strip; index: number }) {
  const { t } = useTranslation();
  const format = useNumber();
  const { selection, select, update, change, items } = useApp();
  const s = strip.sections[index]!;
  const before = strip.sections[index - 1];
  const cable = before && dist(path(before).at(-1)!, path(s)[0]!) > 6;
  const several = strip.sections.length > 1;
  const name = `${index + 1}. ${t(`shape.${s.shape}`)}`;
  const edit = (fn: (q: Section) => void, field: string) =>
    update(
      strip.id,
      (i) => {
        const copy = structuredClone(i) as Strip;
        fn(copy.sections[index]!);
        return copy;
      },
      `${field}-${strip.id}-${index}`,
    );
  /** a typed size counts, whatever the drawing and the scale of the photo say (SIM-06) */
  const size = (fn: (q: Section) => void, field: string) =>
    edit((q) => {
      q.measured = false;
      fn(q);
    }, field);
  return (
    <li>
      <div className={`sim-row ${selection.section === index ? 'bg-primary-subtle' : ''}`}>
        <button
          type="button"
          className="sim-row-name"
          title={several ? t('section.select') : undefined}
          onClick={() => several && select({ ids: [strip.id], section: index })}
        >
          {name}
          {cable && <small className="text-body-secondary"> {t('section.afterCable')}</small>}
        </button>
        {s.shape === 'rect' ? (
          <>
            <NumberInput
              label={`${name}: ${t('section.width')}`}
              value={s.width}
              min={0.05}
              max={50}
              onChange={(v) => size((q) => setRectSize(q, v, q.height), 'width')}
            />
            ×
            <NumberInput
              label={`${name}: ${t('section.height')}`}
              value={s.height}
              min={0.05}
              max={50}
              onChange={(v) => size((q) => setRectSize(q, q.width, v), 'height')}
            />
          </>
        ) : (
          <NumberInput
            label={`${name}: ${t('section.length')}`}
            value={s.length}
            min={0.05}
            max={200}
            onChange={(v) => size((q) => (q.length = v), 'length')}
          />
        )}
        m
        {several && (
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            aria-label={`${name}: ${t('section.delete')}`}
            onClick={() => {
              change({ items: removeSelected(items, { ids: [strip.id], section: index }) });
              select({ ids: [strip.id], section: null });
            }}
          >
            ×
          </button>
        )}
      </div>
      {s.shape === 'rect' && (
        <div className="d-flex gap-2 align-items-center small text-body-secondary mb-2 ps-1">
          <span>{t('section.around', { length: format(s.length) })}</span>
          <select
            className="form-select form-select-sm w-auto ms-auto"
            aria-label={`${name}: ${t('section.start')}`}
            value={s.start}
            onChange={(e) => edit((q) => (q.start = Number(e.target.value)), 'start')}
          >
            {STARTS.map((c, i) => (
              <option key={c} value={i / 2}>
                {t('section.startAt', { corner: t(`corner.${c}`) })}
              </option>
            ))}
            {!Number.isInteger(s.start * 2) && <option value={s.start}>{t('section.startFree')}</option>}
          </select>
        </div>
      )}
    </li>
  );
}

function StripFields({ strip }: { strip: Strip }) {
  const { t } = useTranslation();
  const format = useNumber();
  const { items, selection, scale, change, select, setTool, update } = useApp();
  const others = items.filter((i) => i.id !== strip.id && isStrip(i));
  const type = ledType(strip.type);
  const block = blockSize(type);
  const section = selection.section;
  const own = section === null ? (strip.sections.length === 1 ? 0 : null) : section;
  const corner = own !== null && strip.sections[own]?.shape === 'line' ? own : null;
  const set = (next: Partial<Strip>, key: string) => update(strip.id, (i) => ({ ...i, ...next }) as Strip, `${key}-${strip.id}`);
  return (
    <>
      <div className="row g-2">
        <div className="col">
          <Field label={t(block ? 'strip.blocks' : 'strip.density')}>
            <NumberInput
              key={type.id}
              integer
              value={strip.perM / (block ?? 1)}
              min={1}
              max={Math.floor(MAX_PER_M / (block ?? 1))}
              options={block ? [] : type.perM}
              onChange={(n) => set({ perM: n * (block ?? 1) }, 'perM')}
            />
          </Field>
        </div>
        <div className="col">
          <Field label={t('strip.group')}>
            <NumberInput integer value={strip.group} min={1} max={100} onChange={(group) => set({ group }, 'group')} />
          </Field>
        </div>
      </div>
      <h3 className="sim-label">{t('strip.sections')}</h3>
      <ol className="list-unstyled mb-1">
        {strip.sections.map((_, k) => (
          <SectionRow key={k} strip={strip} index={k} />
        ))}
      </ol>
      {perMetre(scale) !== null &&
        (isMeasurable(strip, section) ? (
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => update(strip.id, (i) => measured(i, section))}>
            {t('scale.one')}
          </button>
        ) : (
          <p className="small text-body-secondary mb-0" data-testid="measured">
            {t('scale.measured')}
          </p>
        ))}
      <div className="d-flex flex-wrap gap-1 my-2">
        {SHAPES.map((s) => (
          <button key={s} type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setTool(s, true)}>
            + {t(`shape.${s}`)}
          </button>
        ))}
      </div>
      {others.length > 0 && (
        <select
          className="form-select form-select-sm mb-2"
          aria-label={t('strip.join')}
          value=""
          onChange={(e) => change({ items: joined(items, strip.id, Number(e.target.value)) })}
        >
          <option value="">{t('strip.join')} …</option>
          {others.map((o) => (
            <option key={o.id} value={o.id} disabled={!canJoin(strip, o)}>
              {canJoin(strip, o) ? t('strip.joinOne', { name: o.name }) : t('strip.joinOther', { name: o.name })}
            </option>
          ))}
        </select>
      )}
      <p className="alert alert-secondary py-2 small mb-2" data-testid="sum">
        {t('strip.sum', { length: format(totalLength(strip)), leds: format(ledCount(strip)), pixels: format(pixelCount(strip)) })}
        {strip.group > 1 && ` ${t('strip.together', { group: strip.group, n: format(pixelsPerM(strip)) })}`}
      </p>
      <div className="d-flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm"
          onClick={() => {
            update(strip.id, (i) => flipped(i as Strip));
            select({ ids: [strip.id], section: null });
          }}
        >
          {strip.sections.length === 1 && isClosed(strip.sections[0]!) ? t('strip.turn') : t('strip.flip')}
        </button>
        {corner !== null && (
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() =>
              update(strip.id, (i) => ({ ...i, sections: strip.sections.map((q, k) => (k === corner ? withCorner(q) : q)) }) as Strip)
            }
          >
            {t('strip.corner')}
          </button>
        )}
        {section !== null && strip.sections.length > 1 && (
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => {
              const id = nextId(items);
              change({
                items: splitOff(
                  items,
                  strip.id,
                  section,
                  id,
                  freeName(items, (n) => t('name.strip', { n })),
                ),
              });
              select({ ids: [id], section: null });
            }}
          >
            {t('strip.split')}
          </button>
        )}
      </div>
    </>
  );
}

function MatrixFields({ matrix }: { matrix: Matrix }) {
  const { t } = useTranslation();
  const format = useNumber();
  const update = useApp((s) => s.update);
  const several = panelCount(matrix) > 1;
  const leds = ledCount(matrix);
  const [width, height] = matrixSize(matrix);
  const size = (key: 'cols' | 'rows', count: 'across' | 'down') => (
    <div className="col">
      <Field label={t(several ? `panels.${key}` : `matrix.${key}`)}>
        <NumberInput
          integer
          value={matrix[key]}
          min={2}
          max={Math.floor(MAX_FIELD / matrix.panels[count])}
          onChange={(v) => update(matrix.id, (i) => ({ ...i, [key]: v }) as Matrix, `${key}-${matrix.id}`)}
        />
      </Field>
    </div>
  );
  const panels = (key: 'across' | 'down', other: 'across' | 'down', pixels: number) => (
    <div className="col">
      <Field label={t(`panels.${key}`)}>
        <NumberInput
          integer
          value={matrix.panels[key]}
          min={1}
          max={Math.min(Math.floor(MAX_PANELS / matrix.panels[other]), Math.floor(MAX_FIELD / pixels))}
          onChange={(v) =>
            update(matrix.id, (i) => ({ ...i, panels: { ...(i as Matrix).panels, [key]: v } }) as Matrix, `${key}-${matrix.id}`)
          }
        />
      </Field>
    </div>
  );
  return (
    <>
      <div className="row g-2 align-items-end">
        {size('cols', 'across')}
        {size('rows', 'down')}
      </div>
      <div className="row g-2 align-items-end">
        {panels('across', 'down', matrix.cols)}
        {panels('down', 'across', matrix.rows)}
      </div>
      {several && (
        <p className="alert alert-secondary py-2 small mb-2" data-testid="matrix-sum">
          {t('panels.sum', { panels: panelCount(matrix), width, height, pixels: format(pixelCount(matrix)) })}
        </p>
      )}
      {leds > pixelCount(matrix) && (
        <p className="small mb-2" data-testid="matrix-leds">
          {t('matrix.leds', { pixels: format(pixelCount(matrix)), group: leds / pixelCount(matrix), leds: format(leds) })}
        </p>
      )}
      <h3 className="h6 mt-2">{t('matrix.wiring')}</h3>
      <MatrixWiring matrix={matrix} />
      <p className="small text-body-secondary">{t('matrix.wiringHint')}</p>
    </>
  );
}

function Details({ item }: { item: Item }) {
  const { t } = useTranslation();
  const { items, selection, change, select, update, setStep } = useApp();
  const typeLabel = useId();
  return (
    <>
      <div className="d-flex gap-2 mb-3 align-items-center small">
        <span className="text-body-secondary me-auto">{t('panel.order')}</span>
        {([-1, 1] as const).map((by) => {
          const next = reordered(items, item.id, by);
          return (
            <button
              key={by}
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={next === items}
              onClick={() => change({ items: next })}
            >
              {by < 0 ? t('panel.forward') : t('panel.back')}
            </button>
          );
        })}
      </div>
      <h2 className="h6">{item.name}</h2>
      <Field label={t('panel.name')}>
        <input
          className="form-control form-control-sm"
          value={item.name}
          maxLength={32}
          onChange={(e) => update(item.id, (i) => ({ ...i, name: e.target.value }), `name-${item.id}`)}
        />
      </Field>
      <div className="mb-2">
        <span className="sim-label" id={typeLabel}>
          {t('panel.type')}
        </span>
        <TypePicker
          selected={ledType(item.type)}
          labelId={typeLabel}
          onPick={(type) =>
            update(item.id, (i) =>
              isStrip(i) ? { ...i, type: type.id, perM: defaultDensity(type), group: type.group } : { ...i, type: type.id },
            )
          }
        />
      </div>
      {isStrip(item) ? <StripFields strip={item} /> : <MatrixFields matrix={item} />}
      <p className="small">
        <CalculatorLink item={item}>{t('supply.one')}</CalculatorLink>
      </p>
      <div className="d-flex justify-content-between">
        <button
          type="button"
          className="btn btn-outline-danger btn-sm"
          onClick={() => {
            change({ items: removeSelected(items, selection) });
            select(NOTHING);
          }}
        >
          {selection.section === null ? t('panel.delete') : t('section.delete')}
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setStep('effects')}>
          {t('panel.toEffects')}
        </button>
      </div>
    </>
  );
}

export function DrawPanel() {
  const { t } = useTranslation();
  const { items, selection, tool, change, select } = useApp();
  const item = useSelected();
  if (tool === 'scale') return <ScalePanel />;
  if (!items.length) return <p className="mb-0">{t('panel.empty')}</p>;
  return (
    <>
      <h2 className="h6">{t('panel.parts')}</h2>
      <PartList />
      {selection.ids.length === 0 && <p className="mb-0">{t('panel.choose')}</p>}
      {selection.ids.length > 1 && (
        <>
          <p>{t('panel.several', { count: selection.ids.length })}</p>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={() => {
              change({ items: removeSelected(items, selection) });
              select(NOTHING);
            }}
          >
            {t('panel.deleteSeveral', { count: selection.ids.length })}
          </button>
        </>
      )}
      {item && <Details key={item.id} item={item} />}
    </>
  );
}
