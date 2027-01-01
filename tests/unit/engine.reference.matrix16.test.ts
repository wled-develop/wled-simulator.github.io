// @vitest-environment node
import { it } from 'vitest';
import { checkReference } from './engine-runs';

// takes about 1 minute; the limit leaves room for a busy computer
it('every effect looks as recorded: matrix16', { timeout: 400_000 }, () => checkReference('matrix16'));
