import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { InboundWebhookHandlerRegistry } from '../../application/handler-registry';
import { WebhookGatewayService } from '../../application/webhook-gateway.service';
import type { InboundWebhookHandler } from '../../domain/inbound-webhook-handler';

const PROVIDER_LOG_MAX = 40;

function build(): { gateway: WebhookGatewayService; registry: InboundWebhookHandlerRegistry; warnings: string[] } {
  const registry = new InboundWebhookHandlerRegistry();
  const warnings: string[] = [];
  const gateway = new WebhookGatewayService({
    ports: {} as never,
    registry,
    killSwitch: { isEnabled: () => Promise.resolve(true) },
    environment: { logger: { warn: (m: string) => warnings.push(m), error: () => undefined } } as never,
  });
  return { gateway, registry, warnings };
}

/** A handler whose one account verifies nothing; `hasSecret` as given. */
const refusing = (hasSecret?: () => Promise<boolean>) =>
  ({
    provider: 'shipper',
    persistedHeaders: [],
    resolveAccount: () => Promise.resolve({ accountId: '7', businessId: toBusinessId('9') }),
    verify: () => Promise.resolve(false),
    eventKey: () => null,
    process: () => Promise.resolve('ignored'),
    ...(hasSecret === undefined ? {} : { hasSecret }),
  }) satisfies InboundWebhookHandler;

const request = { headers: {}, rawBody: Buffer.from('{}'), contentType: 'application/json' };

describe('WebhookGatewayService refusal log', () => {
  it('logs an unknown provider cut to 40 characters on one line', async () => {
    // Arrange
    const { gateway, warnings } = build();
    const provider = `${'x'.repeat(500)}\nforged line`;

    // Act
    const outcome = await gateway.receive(provider, 'acct', request, new Date());

    // Assert
    expect(outcome).toBe('unknown-provider');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).not.toContain('\n');
    expect(warnings[0]).toContain(JSON.stringify('x'.repeat(PROVIDER_LOG_MAX)));
    expect(warnings[0]?.length).toBeLessThan(200);
  });

  it.each([
    ['no-secret', () => Promise.resolve(false)],
    ['bad-signature', () => Promise.resolve(true)],
    ['bad-signature', undefined],
  ] as const)('refuses an unverified webhook as %s, naming the account', async (expected, hasSecret) => {
    // Arrange
    const { gateway, registry, warnings } = build();
    registry.register(refusing(hasSecret));

    // Act
    const outcome = await gateway.receive('shipper', 'key', request, new Date());

    // Assert
    expect(outcome).toBe(expected);
    expect(warnings).toEqual([`Inbound webhook refused: provider="shipper" account=7 outcome=${expected}`]);
  });

  it('escapes control characters in a short provider', async () => {
    // Arrange
    const { gateway, warnings } = build();

    // Act
    await gateway.receive('a\r\nb\u0000', 'acct', request, new Date());

    // Assert
    expect(warnings[0]).toContain(JSON.stringify('a\r\nb\u0000'));
    expect(warnings[0]).not.toContain('\n');
  });
});
