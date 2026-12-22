import { CarriersPlugin } from '@cod/plugin-carriers';
import { describe, expect, it } from 'vitest';
import { CARRIER_SWEEP, sweptKey } from '../isolation/carriers-sweep';

type Class = abstract new (...args: never[]) => object;
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** Every `METHOD /path` the plugin's controllers declare, read from their Nest decorators (as P4's matrix test). */
const declaredRoutes = (): string[] =>
  (Reflect.getMetadata('controllers', CarriersPlugin) as Class[]).flatMap((controller) => {
    const prefix = Reflect.getMetadata('path', controller) as string;
    const handlers = controller.prototype as Record<string, object>;
    return Object.getOwnPropertyNames(handlers).flatMap((name) => {
      const handler = handlers[name] as object;
      const path = Reflect.getMetadata('path', handler) as string | undefined;
      if (name === 'constructor' || path === undefined) return [];
      const route = `/${prefix}/${path}`.replaceAll(/\/+/g, '/').replace(/(.)\/$/, '$1');
      return [`${METHODS[Reflect.getMetadata('method', handler) as number] ?? '?'} ${route}`];
    });
  });

/** The guard of `tests/e2e/p5-carriers-isolation.e2e.test.ts`: a new carriers route must be swept there. */
describe('the carriers isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutes();

    expect(declared.length).toBeGreaterThan(0);
    expect(CARRIER_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that names an id a foreign probe', () => {
    const unprobed = CARRIER_SWEEP.filter(({ route, foreign }) => route.includes(':') && foreign.length === 0);

    expect(unprobed).toEqual([]);
  });
});
