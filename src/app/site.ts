import type { SiteConfig } from '../shared';

export const site: SiteConfig = {
  tool: 'simulator',
  title: { de: 'WLED Simulator', en: 'WLED Simulator' },
  languages: ['de', 'en'],
  legal: {},
  // switched on with the go-live (step S8)
  counter: false,
};

/** one colour per letter (G-35), taken from the sequence of the other sites */
export const titleColors = [
  'red',
  'orange',
  'darkblue',
  'blue',
  'violet',
  'deeppink',
  'darkmagenta',
  'mediumblue',
  'orangered',
  'dodgerblue',
  'darkgreen',
  'crimson',
  'magenta',
] as const;
