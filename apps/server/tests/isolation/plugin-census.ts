import { getMetadataArgsStorage } from 'typeorm';

type Class = abstract new (...args: never[]) => object;
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

export const declaredRoutesOf = (plugin: Class): string[] =>
  (Reflect.getMetadata('controllers', plugin) as Class[]).flatMap((controller) => {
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

export function tablesOf(plugin: Class): string[] {
  const { tables } = getMetadataArgsStorage();
  return (Reflect.getMetadata('entities', plugin) as Class[]).map(
    (entity) => tables.find((table) => table.target === entity)?.name ?? entity.name,
  );
}
