import { expect, it, vi } from 'vitest';
import { NamedMembers } from '../../application/named-members.service';
import { CALLER } from '../fakes/wallet-world';

it('asks for each member once, and leaves out entries nobody made and members no longer known', async () => {
  const namesOf = vi.fn().mockResolvedValue(new Map([[3, 'Amina B']]));

  const named = await new NamedMembers({ namesOf }).of(CALLER.scope, ['3', null, '3', '4']);

  expect(named).toEqual({ '3': 'Amina B' });
  expect(namesOf).toHaveBeenCalledExactlyOnceWith(CALLER.scope, [3, 4]);
});

it('asks nothing when no entry has a member', async () => {
  const namesOf = vi.fn();

  expect(await new NamedMembers({ namesOf }).of(CALLER.scope, [null])).toEqual({});
  expect(namesOf).not.toHaveBeenCalled();
});
