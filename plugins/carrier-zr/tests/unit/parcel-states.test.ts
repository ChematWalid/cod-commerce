import { describe, expect, it } from 'vitest';
import { stateIdOf } from '../../domain/parcel-states';

const flow = (isDefault: boolean, ...states: [string, string][]) => ({
  isDefault,
  states: states.map(([id, name]) => ({ id, name })),
});

describe('stateIdOf', () => {
  it('reads the default workflow first, and any other only without one', () => {
    expect(stateIdOf([flow(false, ['a', 'x']), flow(true, ['b', 'x'])], 'x')).toBe('b');
    expect(stateIdOf([flow(false, ['a', 'x'])], 'x')).toBe('a');
  });

  it('answers null for a name that is not there, or stands for two states', () => {
    expect(stateIdOf([flow(true, ['a', 'y'])], 'x')).toBeNull();
    expect(stateIdOf([flow(false, ['a', 'x']), flow(false, ['b', 'x'])], 'x')).toBeNull();
  });
});
