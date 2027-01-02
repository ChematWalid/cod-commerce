import { isolateName } from '@cod/shared';
import { expect, it } from 'vitest';
import { storeChoicesOf } from '../../dashboard/model/store-choices';

it('a report is offered for the open stores, then for the archived ones, which say so', () => {
  const stores = { open: [{ id: '1', name: 'Shoes' }], archived: [{ id: '2', name: 'متجر' }] };

  expect(storeChoicesOf(stores, (name) => `${name} (archived)`)).toEqual([
    { value: '1', label: 'Shoes' },
    { value: '2', label: `${isolateName('متجر')} (archived)` },
  ]);
});
