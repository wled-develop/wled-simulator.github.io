import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isStrip, type Item, type Settings } from '../../core/model';
import type { Simulation } from '../../engine/simulation';
import { useApp, useSelected } from '../store';
import { Field, PartList } from './fields';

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
        <output>{value}</output>
      </span>
      <input type="range" className="form-range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Controls({ item, simulation }: { item: Item; simulation: Simulation }) {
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
  const effect = simulation.effects.find((e) => e.id === item.effect);
  const set = (next: Settings, key: string) =>
    update(item.id, (i) => ({ ...i, settings: { ...i.settings, ...next } }), `${key}-${item.id}`);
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
              aria-pressed={e.id === item.effect}
              data-chosen={e.id === item.effect || undefined}
              onClick={() =>
                e.id !== item.effect &&
                update(item.id, (i) => ({ ...i, effect: e.id, settings: simulation.effectDefaults(e.id, i.settings) }))
              }
            >
              {e.name}
              {e.matrix && !e.strip && <small> {t('effect.only2d')}</small>}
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
                value={Number(item.settings[key] ?? 0)}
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
                  checked={Boolean(item.settings[key])}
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
                value={Number(item.settings.pal ?? 0)}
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
            {item.colors.map((c, k) => {
              const text = effect.colors[k];
              if (!text) return null;
              return (
                <Field key={k} label={text === '!' ? t(`effect.color${k + 1}`) : text}>
                  <input
                    type="color"
                    className="form-control form-control-color d-block"
                    value={c}
                    onChange={(e) =>
                      update(
                        item.id,
                        (i) => ({ ...i, colors: i.colors.map((old, n) => (n === k ? e.target.value : old)) as Item['colors'] }),
                        `color${k}-${item.id}`,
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
                checked={item.reverse}
                onChange={(e) => update(item.id, (i) => ({ ...i, reverse: e.target.checked }))}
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
  const { items, brightness, change } = useApp();
  const item = useSelected();
  if (!items.length) return <p className="mb-0">{t('panel.empty')}</p>;
  return (
    <>
      <h2 className="h6">{t('panel.parts')}</h2>
      <PartList />
      {!item && <p>{t('panel.choose')}</p>}
      {item && simulation && <Controls key={item.id} item={item} simulation={simulation} />}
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
