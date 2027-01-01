import data from '../../data/products.json';
import { ledType, type Item } from './model';
import { lines } from './wled';

/** Product hints (SIM-75): conditions on the drawing, as in the Calculator never on names or guesses */
export interface Product {
  id: string;
  enabled: boolean;
  url: string;
  name: { de: string; en: string };
  text: { de: string; en: string };
  when: { typesAll?: string[]; outputsMax?: number };
}
export const PRODUCTS = data as { label: Product['name']; products: Product[] };

/** data lines plus clock lines, each needs an output of the controller */
const outputCount = (items: Item[]) => items.reduce((n, i) => n + lines(i).length * (ledType(i.type).clock ? 2 : 1), 0);

export const productHints = (items: Item[], list = PRODUCTS.products): Product[] =>
  items.length === 0
    ? []
    : list.filter(
        ({ enabled, when }) =>
          enabled &&
          (when.typesAll === undefined || items.every((i) => when.typesAll!.includes(i.type))) &&
          (when.outputsMax === undefined || outputCount(items) <= when.outputsMax),
      );
