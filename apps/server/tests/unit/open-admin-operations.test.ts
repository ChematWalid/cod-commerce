import { GUARDED_VENDURE_FIELDS, REFUSED_VENDURE_MUTATIONS } from '@cod/plugin-order-ops';
import { TenantGuard } from '@cod/plugin-tenancy';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PERMISSIONS_METADATA_KEY, VendurePlugin } from '@vendure/core';
import { AdminApiModule } from '@vendure/core/dist/api/api-internal-modules';
import gql from 'graphql-tag';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env';
import { buildPlugins } from '../../src/config/plugins.config';
import { TEST_ENV } from '../support/deployed-env.fixture';
import { ALLOWED_VENDURE_MUTATIONS, REVIEWED_OPEN_OPERATIONS } from './open-admin-operations.reviewed';
import {
  type Class,
  pluginResolvers,
  stockFieldsOf,
  type VendureAdminSchema,
  vendureAdminSchema,
} from './vendure-admin-schema';

type Handler = (...args: never[]) => unknown;

const RESOLVER_TYPE = 'graphql:resolver_type';
const RESOLVER_NAME = 'graphql:resolver_name';
const ROOT_TYPES = new Set(['Query', 'Mutation']);
/** Permissions that every signed-in administrator, or anyone, holds on some channel: none of them names a business. */
const OPEN_PERMISSIONS = new Set(['Authenticated', 'Owner', 'Public']);

interface AdminOperation {
  readonly name: string;
  readonly allow: readonly string[];
  readonly tenantScoped: boolean;
}

const guardsOf = (target: object): unknown[] =>
  (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? [];

/** The Query and Mutation handlers a resolver class declares. */
function operationsOf(resolver: Class): AdminOperation[] {
  const prototype = resolver.prototype as Record<string, Handler>;
  const classScoped = guardsOf(resolver).includes(TenantGuard);
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .flatMap((name) => {
      const handler = prototype[name] as Handler;
      if (!ROOT_TYPES.has(Reflect.getMetadata(RESOLVER_TYPE, handler) as string)) return [];
      return [
        {
          name: (Reflect.getMetadata(RESOLVER_NAME, handler) as string | undefined) ?? name,
          allow: (Reflect.getMetadata(PERMISSIONS_METADATA_KEY, handler) as string[] | undefined) ?? [],
          tenantScoped: classScoped || guardsOf(handler).includes(TenantGuard),
        },
      ];
    });
}

const apiPlugins = () => buildPlugins(loadEnv({ ...TEST_ENV }), 'api');

/**
 * Every Admin API operation of the api role, as it answers at runtime: Vendure's own resolvers first, then the
 * plugins' in registration order, a later handler of the same name replacing an earlier one (as Vendure merges them).
 */
function adminOperations(): Map<string, AdminOperation> {
  const core = (Reflect.getMetadata('providers', AdminApiModule) as Class[]).filter(
    (type) => typeof type === 'function',
  );
  const plugins = pluginResolvers(apiPlugins());
  const operations = new Map<string, AdminOperation>();
  for (const operation of [...core, ...plugins].flatMap(operationsOf)) {
    operations.set(operation.name, operation);
  }
  return operations;
}

const isOpen = ({ allow }: AdminOperation): boolean =>
  allow.length === 0 || allow.some((permission) => OPEN_PERMISSIONS.has(permission));

/**
 * The gate behind D500. An operation every signed-in administrator can call, with no tenant guard, answers the same
 * whatever business the caller belongs to; if it reads a tenant table it reads every business's rows. Each one must
 * be reviewed and listed with the reason it is safe, so a new one (from a Vendure upgrade or a plugin) fails here.
 */
describe('Admin API operations open to every administrator', () => {
  const operations = adminOperations();

  it('finds the stock operations it reads, so an empty result cannot pass silently', () => {
    expect(operations.get('me')?.allow).toContain('Authenticated');
    expect(operations.size).toBeGreaterThan(200);
  });

  it('lets only the superadmin and platform staff call slugForEntity (D500)', () => {
    expect(operations.get('slugForEntity')?.allow).toEqual(['SuperAdmin', 'PlatformStaff']);
  });

  it('lists every open operation without a tenant guard as reviewed, and nothing else', () => {
    const unguardedOpen = [...operations.values()]
      .filter((operation) => isOpen(operation) && !operation.tenantScoped)
      .map((operation) => operation.name)
      .sort();

    expect(unguardedOpen).toEqual(Object.keys(REVIEWED_OPEN_OPERATIONS).sort());
  });
});

describe('the mutations of Vendure and its plugins (issue 803)', () => {
  const refused = Object.keys(REFUSED_VENDURE_MUTATIONS);
  const allowed = Object.values(ALLOWED_VENDURE_MUTATIONS).flat();
  const undecidedIn = ({ mutations }: VendureAdminSchema): string[] =>
    mutations.map(({ name }) => name.value).filter((name) => ![...refused, ...allowed].includes(name));
  const openStockFieldsIn = (schema: VendureAdminSchema): Record<string, string[]> =>
    Object.fromEntries(
      schema.mutations
        .filter(({ name }) => allowed.includes(name.value))
        .map((mutation) => [mutation.name.value, stockFieldsOf(schema, mutation)] as const)
        .filter(([, fields]) => fields.length > 0),
    );
  const guarded = Object.fromEntries(
    Object.entries(GUARDED_VENDURE_FIELDS).map(([name, { fields }]) => [name, [...fields].sort()]),
  );
  let schema: VendureAdminSchema;

  beforeAll(async () => {
    schema = await vendureAdminSchema(apiPlugins());
  });

  it('are each decided once: refused for everyone, or allowed for a stated reason', () => {
    expect(schema.mutations.length).toBeGreaterThan(150);
    expect([...refused, ...allowed].sort()).toEqual(schema.mutations.map(({ name }) => name.value).sort());
  });

  it('answer with the refusal, whatever plugin comes after', () => {
    const operations = adminOperations();

    expect(refused.filter((name) => operations.get(name)?.allow.join() !== 'Authenticated')).toEqual([]);
  });

  it('set no stock through an allowed one: every input field about stock, at any depth, is guarded', () => {
    expect(openStockFieldsIn(schema)).toEqual(guarded);
  });

  it('fail this gate when a plugin that is not ours brings a mutation or a stock field nobody decided on', async () => {
    // eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a plugin is a class; its schema is all it brings
    class Newcomer {}
    VendurePlugin({
      adminApiExtensions: {
        schema: gql`
          extend type Mutation {
            emptyTheShelves: Boolean!
          }
          input ShelfInput {
            inventory: Int
          }
          extend input UpdateProductInput {
            shelf: ShelfInput
          }
        `,
      },
    })(Newcomer);

    const extended = await vendureAdminSchema([...apiPlugins(), Newcomer]);

    expect(undecidedIn(schema)).toEqual([]);
    expect(undecidedIn(extended)).toEqual(['emptyTheShelves']);
    expect(openStockFieldsIn(extended)).toEqual({
      ...guarded,
      updateProduct: ['shelf.inventory'],
      updateProducts: ['shelf.inventory'],
    });
  });
});
