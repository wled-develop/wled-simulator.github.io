import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { segmentIn } from '../../core/edit';
import { isStrip, type Item, type Look, type Settings, type Strip } from '../../core/model';
import {
  divided,
  dividedAtSections,
  looks,
  segmentsOf,
  startLimits,
  withLook,
  withoutSegment,
  withSegmentStart,
} from '../../core/segments';
import { canFlash } from '../../engine/flashes';
import type { Simulation } from '../../engine/simulation';
import { useApp, useSelected } from '../store';
import { Field, NumberInput, PartList } from './fields';
import { useNumber } from '../useNumber';

/** keys of WLED's sliders and options in the order of the effect description */
const SLIDERS = ['sx', 'ix', 'c1', 'c2', 'c3'];
const OPTIONS = ['o1', 'o2', 'o3'];

function Slider({
  label,
  value,
  min = 0,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="d-block mb-1">
      <span className="sim-label d-flex justify-content-between">
        <span>{label}</span>
        {/* no <output>: the label would name it instead of the slider */}
        <span>{value}</span>
      </span>
      <input
        type="range"
        className="form-range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

/** Division of a strip into segments with effects of their own (SIM-35) */
function Segments({ strip, segment, simulation }: { strip: Strip; segment: number; simulation: Simulation }) {
  const { t } = useTranslation();
  const format = useNumber();
  const { update, select } = useApp();
  const ranges = segmentsOf(strip);
  const own = ranges[segment]!;
  const choose = (k: number) => select({ ids: [strip.id], section: null, segment: k });
  const change = (fn: (s: Strip) => Strip, key?: string) => update(strip.id, (i) => fn(i as Strip), key);
  const several = ranges.length > 1;
  const [min, max] = segment ? startLimits(strip, segment) : [0, 0];
  return (
    <section className="mb-3" aria-labelledby="segments-title">
      <h2 className="h6" id="segments-title">
        {t('segment.title')}
      </h2>
      {several ? (
        <ol className="list-group mb-2" data-testid="segments">
          {ranges.map(({ look, start, length }, k) => (
            <li key={k} className="list-group-item p-0">
              <button
                type="button"
                className={`sim-part ${k === segment ? 'active' : ''}`}
                aria-pressed={k === segment}
                onClick={() => choose(k)}
              >
                <span className="flex-grow-1 text-start">
                  {k + 1} · {simulation.effects.find((e) => e.id === look.effect)?.name}
                </span>
                <small>
                  {length > 0 ? t('segment.range', { from: format(start + 1), to: format(start + length) }) : t('segment.empty')}
                </small>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="small mb-2">{t('segment.one')}</p>
      )}
      {segment > 0 && max >= min && (
        <Field label={t('segment.start')}>
          <NumberInput
            key={segment}
            integer
            value={own.start + 1}
            min={min + 1}
            max={max + 1}
            onChange={(v) => change((s) => withSegmentStart(s, segment, v - 1), `border${segment}-${strip.id}`)}
          />
        </Field>
      )}
      <div className="d-flex flex-wrap gap-1">
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm"
          disabled={own.length < 2}
          onClick={() => {
            change((s) => divided(s, segment));
            choose(segment + 1);
          }}
        >
          {t('segment.divide')}
        </button>
        {dividedAtSections(strip) !== strip && (
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => {
              change(dividedAtSections);
              choose(0);
            }}
          >
            {t('segment.atSections')}
          </button>
        )}
        {several && (
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={() => {
              change((s) => withoutSegment(s, segment));
              choose(Math.max(0, segment - 1));
            }}
          >
            {t('segment.remove')}
          </button>
        )}
      </div>
    </section>
  );
}

function Controls({ item, segment, simulation }: { item: Item; segment: number; simulation: Simulation }) {
  const { t } = useTranslation();
  const { update } = useApp();
  const [search, setSearch] = useState('');
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // once, when the list appears: bring the chosen effect into view
    const chosen = list.current?.querySelector<HTMLElement>('[data-chosen]');
    if (chosen) list.current!.scrollTop = chosen.offsetTop - list.current!.offsetTop - 70;
  }, []);
  const matrix = !isStrip(item);
  const fits = simulation.effects.filter((e) => !e.audio && (matrix || e.strip));
  const shown = fits.filter((e) => e.name.toLowerCase().includes(search.trim().toLowerCase()));
  const look = looks(item)[segment]!;
  const effect = simulation.effects.find((e) => e.id === look.effect);
  const change = (fn: (l: Look) => Look, key?: string) =>
    update(item.id, (i) => withLook(i, segment, fn), key && `${key}-${item.id}-${segment}`);
  const set = (next: Settings, key: string) => change((l) => ({ ...l, settings: { ...l.settings, ...next } }), key);
  const label = (text: string, key: string) => (text === '!' ? t(`effect.${key}`) : text);
  return (
    <>
      <input
        type="search"
        className="form-control form-control-sm mb-2"
        placeholder={t('effect.search')}
        aria-label={t('effect.search')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul ref={list} className="sim-effects list-unstyled mb-2" aria-label={t('effect.list')} tabIndex={0}>
        {shown.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              aria-pressed={e.id === look.effect}
              data-chosen={e.id === look.effect || undefined}
              onClick={() =>
                e.id !== look.effect && change((l) => ({ ...l, effect: e.id, settings: simulation.effectDefaults(e.id, l.settings) }))
              }
            >
              {e.name}
              {e.matrix && !e.strip && <small> {t('effect.only2d')}</small>}
              {canFlash(e.id) && <small> {t('effect.canFlash')}</small>}
            </button>
          </li>
        ))}
        {!shown.length && <li className="p-2">{t('effect.none')}</li>}
      </ul>
      <p className="small text-body-secondary">{t('effect.audioLater')}</p>
      {effect && (
        <>
          {SLIDERS.map((key, k) => {
            const text = effect.controls[k];
            const max = key === 'c3' ? 31 : 255; // custom 3 has 5 bits in WLED
            return text ? (
              <Slider
                key={key}
                label={label(text, key)}
                value={Number(look.settings[key] ?? 0)}
                max={max}
                onChange={(v) => set({ [key]: v }, key)}
              />
            ) : null;
          })}
          {OPTIONS.map((key, k) => {
            const text = effect.controls[SLIDERS.length + k];
            return text ? (
              <label key={key} className="form-check form-switch">
                <input
                  className="form-check-input"
                  type="checkbox"
                  checked={Boolean(look.settings[key])}
                  onChange={(e) => set({ [key]: e.target.checked }, key)}
                />
                <span className="form-check-label">{label(text, key)}</span>
              </label>
            ) : null;
          })}
          {effect.palette && (
            <Field label={t('effect.palette')}>
              <select
                className="form-select form-select-sm"
                value={Number(look.settings.pal ?? 0)}
                onChange={(e) => set({ pal: Number(e.target.value) }, 'pal')}
              >
                {simulation.palettes.map((p, k) => (
                  <option key={k} value={k}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="d-flex gap-3 mb-2">
            {look.colors.map((c, k) => {
              const text = effect.colors[k];
              if (!text) return null;
              return (
                <Field key={k} label={text === '!' ? t(`effect.color${k + 1}`) : text}>
                  <input
                    type="color"
                    className="form-control form-control-color d-block"
                    value={c}
                    onChange={(e) =>
                      change(
                        (l) => ({ ...l, colors: l.colors.map((old, n) => (n === k ? e.target.value : old)) as Look['colors'] }),
                        `color${k}`,
                      )
                    }
                  />
                </Field>
              );
            })}
          </div>
          {!matrix && (
            <label className="form-check form-switch mb-2">
              <input
                className="form-check-input"
                type="checkbox"
                checked={look.reverse}
                onChange={(e) => change((l) => ({ ...l, reverse: e.target.checked }))}
              />
              <span className="form-check-label">{t('effect.reverse')}</span>
            </label>
          )}
        </>
      )}
    </>
  );
}

export function EffectPanel({ simulation }: { simulation: Simulation | null }) {
  const { t } = useTranslation();
  const { items, brightness, selection, change } = useApp();
  const item = useSelected();
  const segment = item ? segmentIn(selection, item) : 0;
  if (!items.length) return <p className="mb-0">{t('panel.empty')}</p>;
  return (
    <>
      <h2 className="h6">{t('panel.parts')}</h2>
      <PartList />
      {!item && <p>{t('panel.choose')}</p>}
      {item && simulation && (
        <>
          {isStrip(item) && <Segments strip={item} segment={segment} simulation={simulation} />}
          <Controls key={`${item.id}-${segment}`} item={item} segment={segment} simulation={simulation} />
        </>
      )}
      <Slider
        label={t('effect.brightness')}
        value={brightness}
        min={1}
        max={255}
        onChange={(v) => change({ brightness: v }, 'brightness')}
      />
    </>
  );
}
