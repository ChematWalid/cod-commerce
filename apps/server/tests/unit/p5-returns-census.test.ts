import { ReturnsPlugin } from '@cod/plugin-returns';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { RETURNS_SWEEP } from '../isolation/returns-operations';
import { RETURNS_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** Every `METHOD /path` the plugin's controllers declare, read from their Nest decorators (as the carriers one). */
const declaredRoutes = (): string[] =>
  (Reflect.getMetadata('controllers', ReturnsPlugin) as Class[]).flatMap((controller) => {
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

/** The guard of `tests/e2e/p5-returns-isolation.e2e.test.ts`: a new returns route or table must be swept there. */
describe('the returns isolation sweep', () => {
  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutes();

    expect(declared.length).toBeGreaterThan(0);
    expect(RETURNS_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that names an id a foreign probe', () => {
    expect(RETURNS_SWEEP.filter(({ route, foreign }) => route.includes(':') && foreign.length === 0)).toEqual([]);
  });

  it('counts every table the returns plugin registers', () => {
    const entities = Reflect.getMetadata('entities', ReturnsPlugin) as Class[];
    const tables = getMetadataArgsStorage().tables;
    const registered = entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);

    expect([...RETURNS_TABLES].sort()).toEqual(registered.sort());
  });
});
