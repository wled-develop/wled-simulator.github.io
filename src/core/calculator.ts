import { isStrip, ledCount, ledType, type Item } from './model';

/** The density the Calculator gets: it only knows those of its list. The next smaller one has the lower limits. */
export function calculatorDensity(i: Item): number | null {
  const known = ledType(i.type).perM;
  if (!isStrip(i)) return known[0] ?? null; // a matrix has no density: the lowest limits
  return known.filter((d) => d <= i.perM).at(-1) ?? known[0] ?? null;
}

/** Link that opens the Calculator with LED type and number of LEDs (SIM-74); parameters as in its src/app/state.ts */
export function calculatorUrl(base: string, i: Item, lang: string): string {
  const url = new URL(base);
  url.searchParams.set('led', i.type);
  url.searchParams.set('n', String(ledCount(i)));
  const density = calculatorDensity(i);
  if (density !== null) url.searchParams.set('d', String(density));
  url.searchParams.set('lang', lang);
  return url.href;
}
