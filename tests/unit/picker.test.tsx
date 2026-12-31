import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { StripThumb } from '../../src/app/components/StripThumb';
import { LED_TYPES } from '../../src/core/model';

it.each(LED_TYPES.map((t) => [t.id, t] as const))('%s has a drawing (SIM-20)', (_, type) => {
  const svg = render(<StripThumb led={type} />).container.querySelector('svg')!;
  expect(svg.childElementCount).toBeGreaterThan(0);
  expect(svg.outerHTML).not.toMatch(/NaN|undefined|Infinity/);
});
