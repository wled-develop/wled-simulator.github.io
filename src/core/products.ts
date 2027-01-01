import data from '../../data/products.json';
import { ledCount, ledType, type Item } from './model';
import { lines } from './wled';

/** Product hints (SIM-75): conditions on the drawing, as in the Calculator never on names or guesses */
export interface Product {
  id: string;
  enabled: boolean;
  url: string;
  name: { de: string; en: string };
  text: { de: string; en: string };
  when: { oneVoltage: boolean; currentMax: number | null; outputsMax: number };
}
export const PRODUCTS: { label: Product['name']; types: string[]; products: Product[] } = data;

/** data lines plus clock lines, each needs an output of the controller */
const outputCount = (items: Item[]) => items.reduce((n, i) => n + lines(i).length * (ledType(i.type).clock ? 2 : 1), 0);
/** Ampere at full brightness with all channels, formula of the Calculator */
export const maxCurrent = (items: Item[]): number =>
  items.reduce((sum, i) => sum + ((ledType(i.type).maxPower150 / 150) * ledCount(i)) / ledType(i.type).voltage, 0);

export function productHints(items: Item[], list = PRODUCTS.products): Product[] {
  if (!items.length || !items.every((i) => PRODUCTS.types.includes(i.type))) return [];
  const voltages = new Set(items.map((i) => ledType(i.type).voltage)).size;
  return list.filter(
    ({ enabled, when }) =>
      enabled &&
      (!when.oneVoltage || voltages === 1) &&
      (when.currentMax === null || maxCurrent(items) <= when.currentMax) &&
      outputCount(items) <= when.outputsMax,
  );
}
