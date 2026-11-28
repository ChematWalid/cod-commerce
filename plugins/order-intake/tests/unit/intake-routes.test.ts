import { INTAKE_API_ROUTES } from '@cod/shared';
import { Permission, PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { describe, expect, it } from 'vitest';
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
  it('serves the shared order route, public, behind the signed store', () => {
    // Act
    const routes = declaredRoutes();

    // Assert
    expect(routes).toEqual([{ key: `POST ${INTAKE_API_ROUTES.orders}`, allow: Permission.Public }]);
  });
});
