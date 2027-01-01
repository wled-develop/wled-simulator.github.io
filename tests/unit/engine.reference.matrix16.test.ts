// @vitest-environment node
import { it } from 'vitest';
import { checkReference } from './engine-runs';

it('every effect looks as recorded: matrix16', { timeout: 400_000 }, () => checkReference('matrix16'));
