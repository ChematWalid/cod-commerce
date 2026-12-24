import { describe, expect, it, vi } from 'vitest';
import { InboundWebhookHandlerRegistry } from '../../application/handler-registry';
import { WebhookGatewayService } from '../../application/webhook-gateway.service';
import type { InboundWebhookHandler } from '../../domain/inbound-webhook-handler';

const handler = (provider: string, more: Partial<InboundWebhookHandler>): InboundWebhookHandler => ({
  provider,
  persistedHeaders: [],
  resolveAccount: (key) => Promise.resolve(key === 'known' ? { accountId: '1', businessId: '2' as never } : null),
  verify: () => Promise.resolve(false),
  eventKey: () => null,
  process: () => Promise.resolve('ignored'),
  ...more,
});

function build(isOn = true) {
  const log = vi.fn();
  const registry = new InboundWebhookHandlerRegistry();
  registry.register(handler('checks', { subscriptionToken: ({ token }) => token as string }));
  registry.register(handler('plain', {}));
  const gateway = new WebhookGatewayService({
    ports: {} as never,
    registry,
    killSwitch: { isEnabled: () => Promise.resolve(isOn) },
    environment: { logger: { warn: log, error: log } } as never,
  });
  return { gateway, log };
}

describe('WebhookGatewayService.subscriptionEcho (D5413)', () => {
  it.each(['a', 'Az09_-', 'x'.repeat(128)])('echoes %s for a known account', async (token) => {
    expect(await build().gateway.subscriptionEcho('checks', 'known', { token })).toBe(token);
  });

  it.each(['', 'x'.repeat(129), '<b>', 'a b', 'a\n', 'a\r\nSet-Cookie: x=1', 'a\u0000', 'é', '=cmd'])(
    'refuses the token %j',
    async (token) => {
      expect(await build().gateway.subscriptionEcho('checks', 'known', { token })).toBeNull();
    },
  );

  it.each([
    ['an unknown account', 'checks', 'other', true],
    ['an unknown provider', 'nobody', 'known', true],
    ['a provider without the check', 'plain', 'known', true],
    ['a gateway that is switched off', 'checks', 'known', false],
  ])('answers null and logs nothing for %s', async (_case, provider, key, isOn) => {
    // Arrange
    const { gateway, log } = build(isOn);

    // Act
    const echoed = await gateway.subscriptionEcho(provider, key, { token: 'tok' });

    // Assert
    expect(echoed).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
});
