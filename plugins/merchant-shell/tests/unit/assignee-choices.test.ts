import { describe, expect, it } from 'vitest';
import { assigneeChoicesOf } from '../../dashboard/model/assignee-choices';

const BUILT_IN = { me: 'Me', none: 'Unassigned' };

describe('assigneeChoicesOf', () => {
  it('offers Me and Unassigned alone when the team cannot be read', () => {
    expect(assigneeChoicesOf(undefined, BUILT_IN).map(({ value }) => value)).toEqual(['me', 'none']);
  });

  it('adds the members who have signed in, by name or else by email', () => {
    const choices = assigneeChoicesOf(
      [
        { administratorId: '9', name: 'Sara', email: 's@x.dz' },
        { administratorId: '10', name: null, email: 'k@x.dz' },
        { administratorId: null, name: 'Invited', email: 'i@x.dz' },
      ],
      BUILT_IN,
    );

    expect(choices.slice(2)).toEqual([
      { value: '9', label: 'Sara' },
      { value: '10', label: 'k@x.dz' },
    ]);
  });
});
