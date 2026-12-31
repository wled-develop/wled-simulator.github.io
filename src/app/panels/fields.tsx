import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toggled } from '../../core/edit';
import { pixelCount } from '../../core/model';
import { useApp } from '../store';
import { useNumber } from '../useNumber';

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="d-block mb-2">
    <span className="sim-label">{label}</span>
    {children}
  </label>
);

interface NumberInputProps {
  id?: string;
  value: number | null;
  min: number;
  max: number;
  integer?: boolean;
  /** only for fields that may stay empty */
  onClear?: () => void;
  onChange: (v: number) => void;
  label?: string;
  className?: string;
  placeholder?: string;
  options?: number[];
}
/** Keeps what is being typed and passes on valid values only */
export function NumberInput({
  id,
  value,
  min,
  max,
  integer,
  onClear,
  onChange,
  label,
  className = '',
  placeholder,
  options,
}: NumberInputProps) {
  const [text, setText] = useState<string | null>(null);
  const listId = useId();
  const valid = (s: string) => {
    const v = Number(s);
    return s.trim() !== '' && v >= min && v <= max && (!integer || Number.isInteger(v));
  };
  const invalid = text !== null && !valid(text) && !(text === '' && onClear);
  return (
    <>
      <input
        id={id}
        type="number"
        step={integer ? 1 : 'any'}
        min={min}
        max={max}
        className={`form-control form-control-sm ${invalid ? 'is-invalid' : ''} ${className}`}
        aria-label={label}
        aria-invalid={invalid}
        placeholder={placeholder}
        list={options ? listId : undefined}
        value={text ?? value ?? ''}
        onChange={(e) => {
          setText(e.target.value);
          if (valid(e.target.value)) onChange(Number(e.target.value));
          else if (e.target.value === '') onClear?.();
        }}
        onBlur={() => setText(null)}
      />
      {options && (
        <datalist id={listId}>
          {options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </>
  );
}

/** "My LEDs": also the way to select without a pointer */
export function PartList() {
  const { items, selection, step, select } = useApp();
  return (
    <ul className="list-group mb-3" data-testid="parts">
      {items.map((i, n) => {
        const active = selection.ids.includes(i.id);
        return (
          <li key={i.id} className="list-group-item p-0">
            <button
              type="button"
              className={`sim-part ${active ? 'active' : ''}`}
              aria-pressed={active}
              onClick={(e) =>
                select(
                  step === 'draw' && (e.shiftKey || e.ctrlKey || e.metaKey) ? toggled(selection, i.id) : { ids: [i.id], section: null },
                )
              }
            >
              <span className="sim-count">{n + 1}</span>
              <span className="flex-grow-1 text-start">{i.name}</span>
              <small>
                <Pixels n={pixelCount(i)} />
              </small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
export function Pixels({ n }: { n: number }) {
  const { t } = useTranslation();
  const format = useNumber();
  return t('panel.pixels', { count: n, n: format(n) });
}
