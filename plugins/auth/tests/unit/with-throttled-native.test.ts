import { type AuthenticationStrategy, NativeAuthenticationStrategy } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import {
  ThrottledNativeAuthenticationStrategy,
  withThrottledNative,
} from '../../infrastructure/throttled-native-authentication.strategy';

const OTHER_STRATEGY = { name: 'synthetic-other' } as AuthenticationStrategy;

describe('withThrottledNative', () => {
  it('puts the throttled strategy first, drops the stock native one and keeps the others', () => {
    // Arrange
    const strategies = [new NativeAuthenticationStrategy(), OTHER_STRATEGY];

    // Act
    const replaced = withThrottledNative(strategies);

    // Assert
    expect(replaced).toHaveLength(2);
    expect(replaced[0]).toBeInstanceOf(ThrottledNativeAuthenticationStrategy);
    expect(replaced[1]).toBe(OTHER_STRATEGY);
  });
});
