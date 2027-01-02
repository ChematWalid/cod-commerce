import { expect, it } from 'vitest';
import { recordersOf } from '../../api/costs/recorders';

it('are those who made a row and those who corrected it, also of rows nobody is named for', () => {
  const rows = [{ actorId: '3', corrections: [{ actorId: '4' }, { actorId: null }] }, { corrections: [] }];

  expect(recordersOf(rows)).toEqual(['3', '4', null, null]);
});
