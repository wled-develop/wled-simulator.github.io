import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { pick, type Lang } from '../../shared';
import { LED_TYPES, type LedType } from '../../core/model';
import { StripThumb } from './StripThumb';

const channelLabel = (l: LedType) => (l.channels === 'rgbcct' ? 'RGB+CCT' : l.channels.toUpperCase());
const VOLTAGES = [...new Set(LED_TYPES.map((l) => l.voltage))].sort((a, b) => a - b);

/**
 * LED type as in the Calculator's compact view (SIM-20, CAL-33): a select-like button that opens a searchable list grouped by
 * voltage, every entry with a small drawing. Keyboard: arrows, Home/End,
 * Enter to choose, Escape to close (ARIA combobox with listbox).
 */
export function TypePicker({ selected, onPick, labelId }: { selected: LedType; onPick: (l: LedType) => void; labelId: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  // a plain number means the voltage or part of the type name ("24", "2815"), not a density in the description
  const matches = (l: LedType, w: string) =>
    /^\d+v?$/.test(w)
      ? String(l.voltage) === w.replace('v', '') || l.name.toLowerCase().includes(w)
      : `${l.name} ${l.voltage}v ${channelLabel(l)} ${pick(l.description, lang)}`.toLowerCase().includes(w);
  const groups = VOLTAGES.map((v) => ({ v, items: LED_TYPES.filter((l) => l.voltage === v && words.every((w) => matches(l, w))) })).filter(
    (g) => g.items.length > 0,
  );
  const flat = groups.flatMap((g) => g.items);
  const optionId = (l: LedType) => `${id}-o-${l.id}`;

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const close = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const l = flat[active];
    if (l) document.getElementById(optionId(l))?.scrollIntoView({ block: 'nearest' });
  });

  const show = () => {
    setQuery('');
    setActive(VOLTAGES.flatMap((v) => LED_TYPES.filter((l) => l.voltage === v)).indexOf(selected));
    setOpen(true);
  };
  const choose = (l: LedType) => {
    if (l !== selected) onPick(l); // choosing the same type again must not reset the visitor's own values
    setOpen(false);
    trigger.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const last = flat.length - 1;
    if (e.key === 'ArrowDown') setActive((a) => Math.min(last, a + 1));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Enter' && flat[active]) choose(flat[active]);
    else if (e.key === 'Escape') {
      setOpen(false);
      trigger.current?.focus();
    } else return;
    e.preventDefault();
  };

  return (
    <div
      className="wled-tp"
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        id={`${id}-btn`}
        type="button"
        className="form-select form-select-sm wled-tp-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${id}-btn`}
        data-testid="type-picker"
        onClick={() => (open ? setOpen(false) : show())}
      >
        <span className="wled-tp-thumb" aria-hidden="true">
          <StripThumb led={selected} className="wled-tp-svg" />
        </span>
        <span className="text-truncate">
          {selected.name} · {selected.voltage} V · {channelLabel(selected)}
        </span>
      </button>
      {open && (
        <div className="wled-tp-panel">
          <input
            ref={input}
            className="form-control form-control-sm"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={flat[active] ? optionId(flat[active]) : undefined}
            aria-label={t('type.search')}
            placeholder={t('type.search')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
          />
          <div id={`${id}-list`} role="listbox" tabIndex={-1} aria-label={t('panel.type')} className="wled-tp-list">
            {groups.map((g) => (
              <div key={g.v} role="group" aria-label={`${g.v} V`}>
                <div className="wled-tp-group" aria-hidden="true">
                  {g.v} V
                </div>
                {g.items.map((l) => {
                  const i = flat.indexOf(l);
                  return (
                    <div
                      key={l.id}
                      id={optionId(l)}
                      role="option"
                      aria-selected={l === selected}
                      className={`wled-tp-option${i === active ? ' active' : ''}`}
                      data-led-option={l.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => i !== active && setActive(i)}
                      onClick={() => choose(l)}
                    >
                      <span className="wled-tp-thumb" aria-hidden="true">
                        <StripThumb led={l} className="wled-tp-svg" />
                      </span>
                      <span className="wled-tp-text">
                        <span className="fw-semibold">{l.name}</span>{' '}
                        <span className="text-body-secondary small">
                          {l.voltage} V · {channelLabel(l)}
                          {l.perM.length > 0 && ` · ${l.perM.join('/')} ${t('type.perM')}`}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
            {flat.length === 0 && <div className="small text-body-secondary p-2">{t('type.none')}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
