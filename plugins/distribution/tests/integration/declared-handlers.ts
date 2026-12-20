import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { DistributionPlugin } from '../../distribution.plugin';

/*
 * What distribution's REST handlers declare, read from their decorators (copy of order-ops' helper: a plugin never
 * imports another's tests). The registry coverage test compares it with the endpoint registry.
 */

type Handler = (...args: never[]) => unknown;
type Class = abstract new (...args: never[]) => object;

const REQUEST_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** A handler of the code and what its `@Allow` says (`unguarded` when it has none). */
export interface DeclaredHandler {
  readonly key: string;
  readonly allow: string;
}

const allowedBy = (handler: Handler): string =>
  (Reflect.getMetadata(PERMISSIONS_METADATA_KEY, handler) as string[] | undefined)?.join(',') ?? 'unguarded';

/** Every REST route the plugin's controllers declare, keyed `METHOD /path`, in declaration order. */
export function declaredRoutes(): DeclaredHandler[] {
  const controllers = (Reflect.getMetadata('controllers', DistributionPlugin) as Class[] | undefined) ?? [];
  return controllers.flatMap((controller) => {
    const base = Reflect.getMetadata('path', controller) as string;
    const prototype = controller.prototype as Record<string, Handler>;
    return Object.getOwnPropertyNames(prototype).flatMap((name) => {
      const handler = prototype[name] as Handler;
      const path = Reflect.getMetadata('path', handler) as string | undefined;
      if (name === 'constructor' || path === undefined) return [];
      const method = REQUEST_METHODS[Reflect.getMetadata('method', handler) as number];
      const route = `/${base}/${path}`.replaceAll(/\/+/g, '/').replace(/(.)\/$/, '$1');
      return [{ key: `${method ?? 'UNKNOWN'} ${route}`, allow: allowedBy(handler) }];
    });
  });
}
