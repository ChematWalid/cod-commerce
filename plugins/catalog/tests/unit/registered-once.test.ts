import { describe, expect, it } from 'vitest';
import { RegisteredOnce } from '../../application/registered-once';

describe('a part another plugin registers once', () => {
  it('is absent until it is registered', () => {
    const registry = new RegisteredOnce<string>('A check');

    expect(registry.current()).toBeUndefined();
    registry.register('the check');
    expect(registry.current()).toBe('the check');
  });

  it('is never silently replaced by a second one', () => {
    const registry = new RegisteredOnce<string>('A check');
    registry.register('first');

    expect(() => {
      registry.register('second');
    }).toThrow('A check is already registered');
    expect(registry.current()).toBe('first');
  });
});
