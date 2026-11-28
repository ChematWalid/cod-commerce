import { describe, expect, it } from 'vitest';
import { OrderSubmitModeError, orderSubmitEnvIssues, readOrderSubmitMode } from '../../src/config/order-submit-env';

const MOCK_OUTSIDE_LOCAL = 'ORDER_SUBMIT_MODE=mock is allowed only when APP_ENV is development or test';

describe('order submit mode', () => {
  it.each([undefined, 'staging', 'production'])('refuses mock when APP_ENV is %s', (appEnv) => {
    // Arrange: an unset APP_ENV counts as deployed (D3223 h); a deployed mock would drop real orders (D3309).
    const env = { APP_ENV: appEnv, ORDER_SUBMIT_MODE: 'mock' };
    // Act + Assert
    expect(orderSubmitEnvIssues(env)).toEqual([MOCK_OUTSIDE_LOCAL]);
    expect(() => readOrderSubmitMode(env)).toThrow(OrderSubmitModeError);
  });

  it.each([undefined, 'staging', 'production'])('defaults to live when APP_ENV is %s', (appEnv) => {
    expect(readOrderSubmitMode({ APP_ENV: appEnv })).toBe('live');
    expect(orderSubmitEnvIssues({ APP_ENV: appEnv })).toEqual([]);
  });

  it.each(['development', 'test'])('defaults to mock when APP_ENV is %s', (appEnv) => {
    expect(readOrderSubmitMode({ APP_ENV: appEnv })).toBe('mock');
  });

  it.each(['development', 'test'])('accepts mock and live when APP_ENV is %s', (appEnv) => {
    expect(readOrderSubmitMode({ APP_ENV: appEnv, ORDER_SUBMIT_MODE: 'mock' })).toBe('mock');
    expect(readOrderSubmitMode({ APP_ENV: appEnv, ORDER_SUBMIT_MODE: ' live ' })).toBe('live');
  });

  it('refuses an unknown mode, naming the rule and not the value', () => {
    const issues = orderSubmitEnvIssues({ APP_ENV: 'development', ORDER_SUBMIT_MODE: 'fake' });
    expect(issues).toEqual(['ORDER_SUBMIT_MODE must be mock or live']);
    expect(issues.join(' ')).not.toContain('fake');
  });
});
