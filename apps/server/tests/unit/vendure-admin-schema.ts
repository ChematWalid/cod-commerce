import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GraphQLTypesLoader } from '@nestjs/graphql';
import { VENDURE_ADMIN_API_TYPE_PATHS } from '@vendure/core';
import {
  flattenPlugins,
  getPluginAPIExtensions,
  graphQLResolversFor,
  isDynamicModule,
} from '@vendure/core/dist/plugin/plugin-metadata';
import gql from 'graphql-tag';
import type { VendurePluginEntry } from '../../src/config/plugins.config';

export type Class = abstract new (...args: never[]) => object;
type Schema = ReturnType<typeof gql>;
type TypeNode = { readonly kind: string; readonly name?: { readonly value: string }; readonly type?: TypeNode };
interface FieldNode {
  readonly name: { readonly value: string };
  readonly type: TypeNode;
  readonly arguments?: readonly FieldNode[];
}
export interface VendureAdminSchema {
  readonly types: ReadonlyMap<string, readonly FieldNode[]>;
  readonly mutations: readonly FieldNode[];
}

const OUR_PLUGIN_PACKAGE = '@cod/plugin-';
const STOCK_FIELD = /stock|inventory/i;

const namedTypeOf = ({ name, type }: TypeNode): string =>
  type === undefined ? (name?.value ?? '') : namedTypeOf(type);

function fieldsByType(schemas: readonly Schema[]): Map<string, FieldNode[]> {
  const types = new Map<string, FieldNode[]>();
  for (const definition of schemas.flatMap(({ definitions }) => definitions)) {
    if (!('fields' in definition)) continue;
    const { value } = definition.name;
    types.set(value, [...(types.get(value) ?? []), ...((definition.fields ?? []) as readonly FieldNode[])]);
  }
  return types;
}

const extensionsOf = (plugins: readonly VendurePluginEntry[]): Schema[] =>
  getPluginAPIExtensions([...plugins], 'admin').flatMap(({ schema }) => {
    const extension = typeof schema === 'function' ? schema() : schema;
    return extension === undefined ? [] : [extension];
  });

async function ourPluginClasses(): Promise<ReadonlySet<unknown>> {
  const manifest = readFileSync(path.join(__dirname, '../../package.json'), 'utf8');
  const { dependencies } = JSON.parse(manifest) as { dependencies: Record<string, string> };
  const ours = Object.keys(dependencies).filter((name) => name.startsWith(OUR_PLUGIN_PACKAGE));
  const packages = await Promise.all(ours.map((name) => import(name) as Promise<Record<string, unknown>>));
  return new Set(packages.flatMap((exported) => Object.values(exported)));
}

export const pluginResolvers = (plugins: readonly VendurePluginEntry[]): Class[] =>
  flattenPlugins([...plugins]).flatMap((plugin) => graphQLResolversFor(plugin, 'admin') as Class[]);

/** Vendure's Admin API: its own mutations and those of any plugin no `@cod/plugin-*` package exports. */
export async function vendureAdminSchema(plugins: readonly VendurePluginEntry[]): Promise<VendureAdminSchema> {
  const core = gql(await new GraphQLTypesLoader().mergeTypesByPaths(VENDURE_ADMIN_API_TYPE_PATHS));
  const ours = await ourPluginClasses();
  const others = flattenPlugins([...plugins]).filter(
    (plugin) => !ours.has(isDynamicModule(plugin) ? plugin.module : plugin),
  );
  return {
    types: fieldsByType([core, ...extensionsOf(plugins)]),
    mutations: fieldsByType([core, ...extensionsOf(others)]).get('Mutation') ?? [],
  };
}

export function stockFieldsOf({ types }: VendureAdminSchema, { arguments: inputs = [] }: FieldNode): string[] {
  const within = (type: TypeNode, path: string, above: readonly string[]): string[] => {
    const name = namedTypeOf(type);
    if (above.includes(name)) return [];
    return (types.get(name) ?? []).flatMap((field) => {
      const at = `${path}${field.name.value}`;
      return STOCK_FIELD.test(field.name.value) ? [at] : within(field.type, `${at}.`, [...above, name]);
    });
  };
  return inputs.flatMap(({ type }) => within(type, '', [])).sort();
}
