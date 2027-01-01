import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { calculatorDensity, calculatorUrl } from '../../core/calculator';
import { isStrip, ledCount, type Item } from '../../core/model';
import { PRODUCTS, productHints } from '../../core/products';
import { pick, type Lang } from '../../shared';
import { tools } from '../../shared/tools';
import { useNumber } from '../useNumber';

const CALCULATOR = tools.find((x) => x.id === 'calculator')!.url;

/** Opens the Calculator with this part (SIM-74) */
export function CalculatorLink({ item, children }: { item: Item; children: string }) {
  const { t, i18n } = useTranslation();
  const density = calculatorDensity(item);
  return (
    <>
      <a href={calculatorUrl(CALCULATOR, item, i18n.language)} target="_blank" rel="noopener" data-testid="calculator">
        {children}
      </a>
      {density !== null && !(isStrip(item) && density === item.perM) && (
        <span className="text-body-secondary">
          {' '}
          {isStrip(item) ? t('supply.density', { density, own: item.perM }) : t('supply.densityMatrix', { density })}
        </span>
      )}
    </>
  );
}

/** What is needed besides the LEDs: power supply (Calculator) and controller (shop, SIM-75) */
export function Supply({ items }: { items: Item[] }) {
  const { t, i18n } = useTranslation();
  const format = useNumber();
  const lang = i18n.language as Lang;
  const hints = productHints(items);
  const label = useId();
  return (
    <>
      <h2 className="h6 mt-3">{t('supply.title')}</h2>
      <p className="small mb-1">{t('supply.text')}</p>
      <ul className="small mb-0 sim-links">
        {items.map((i) => (
          <li key={i.id}>
            <CalculatorLink item={i}>{t('supply.part', { name: i.name, leds: format(ledCount(i)) })}</CalculatorLink>
          </li>
        ))}
      </ul>
      {hints.length > 0 && (
        <aside className="mt-3 small" aria-labelledby={label} data-testid="products">
          <div className="text-body-secondary mb-1" id={label}>
            {pick(PRODUCTS.label, lang)}
          </div>
          <ul className="list-unstyled mb-0 d-grid gap-1">
            {hints.map((p) => (
              <li key={p.id}>
                <a href={p.url} target="_blank" rel="noopener">
                  {pick(p.name, lang)}
                </a>
                : {pick(p.text, lang)}
              </li>
            ))}
          </ul>
        </aside>
      )}
    </>
  );
}
