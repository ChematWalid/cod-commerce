import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { INTAKE_API_ROUTES } from '@cod/shared';
import { Permission, PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { AbandonedCheckoutController } from '../../api/abandoned-checkout.controller';
import { OrderIntakePlugin } from '../../order-intake.plugin';

type Handler = (...args: never[]) => unknown;
type Class = abstract new (...args: never[]) => object;
const REQUEST_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** Every REST route the plugin's controllers declare, keyed `METHOD /path`, with what its `@Allow` holds. */
function declaredRoutes(): { key: string; allow: string }[] {
  const controllers = Reflect.getMetadata('controllers', OrderIntakePlugin) as Class[];
  return controllers.flatMap((controller) => {
    const base = Reflect.getMetadata('path', controller) as string;
    const prototype = controller.prototype as Record<string, Handler>;
    return Object.getOwnPropertyNames(prototype).flatMap((name) => {
      const handler = prototype[name] as Handler;
      const path = Reflect.getMetadata('path', handler) as string | undefined;
      if (name === 'constructor' || path === undefined) return [];
      const method = REQUEST_METHODS[Reflect.getMetadata('method', handler) as number] ?? 'UNKNOWN';
      const permissions = Reflect.getMetadata(PERMISSIONS_METADATA_KEY, handler) as string[] | undefined;
      return [{ key: `${method} /${base}/${path}`, allow: permissions?.join(',') ?? 'unguarded' }];
    });
  });
}

describe('the order intake routes (D3401)', () => {
  it('serves the shared order and abandoned-checkout routes, public, behind the signed store', () => {
    // Act
    const routes = declaredRoutes();

    // Assert
    expect(routes).toEqual([
      { key: `POST ${INTAKE_API_ROUTES.orders}`, allow: Permission.Public },
      { key: `POST ${INTAKE_API_ROUTES.abandoned}`, allow: Permission.Public },
    ]);
  });

  it('limits the abandoned-checkout route by its own fail-open policy (D3422)', () => {
    // Arrange
    const handler = Object.getOwnPropertyDescriptor(AbandonedCheckoutController.prototype, 'upsert')?.value as object;

    // Act: `@RateLimit` keeps its metadata key private, so read every value the handler carries.
    const metadata = Reflect.getMetadataKeys(handler).map((key) => Reflect.getMetadata(key, handler) as unknown);

    // Assert
    expect(metadata).toContain('storefront-abandoned');
    expect(RATE_LIMIT_POLICIES['storefront-abandoned']).toEqual({ capacity: 30, windowSeconds: 60, outage: 'open' });
  });
});
