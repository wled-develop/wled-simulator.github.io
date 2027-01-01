// @vitest-environment node
import { it } from 'vitest';
import { checkReference } from './engine-runs';

it('every effect looks as recorded: strip300', { timeout: 400_000 }, () => checkReference('strip300'));
