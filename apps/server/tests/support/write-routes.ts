import { RequireJsonGuard } from '@cod/plugin-rbac';
import { JsonRequiredError } from '@cod/plugin-tenancy';
import { type DynamicModule, type ExecutionContext, RequestMethod } from '@nestjs/common';
import { MetadataScanner } from '@nestjs/core';
import { Permission, PERMISSIONS_METADATA_KEY, type VendureConfig } from '@vendure/core';

type Class = abstract new (...args: never[]) => object;
type ModuleEntry = Class | DynamicModule;
type Handler = (...args: never[]) => unknown;

const SAFE: ReadonlySet<RequestMethod> = new Set([RequestMethod.GET, RequestMethod.HEAD, RequestMethod.OPTIONS]);

export interface WriteRoute {
  readonly route: string;
  readonly method: string;
  readonly path: string;
  readonly isPublic: boolean;
  readonly takesOnlyJson: boolean;
}

const metadataOf = (key: string, target: object): readonly unknown[] => {
  const value: unknown = Reflect.getMetadata(key, target) ?? [];
  return Array.isArray(value) ? value : [value];
};

const pathsOf = (target: object): readonly string[] => metadataOf('path', target) as readonly string[];

/** The controllers of `plugins` and of every module they import, each once. */
export function controllersOf(plugins: NonNullable<VendureConfig['plugins']>): Class[] {
  const controllers = new Set<Class>();
  const visited = new Set<ModuleEntry>();
  const waiting = [...plugins] as ModuleEntry[];
  for (let entry = waiting.pop(); entry !== undefined; entry = waiting.pop()) {
    if (visited.has(entry)) continue;
    visited.add(entry);
    const dynamic = 'module' in entry ? entry : undefined;
    const target = dynamic?.module ?? (entry as Class);
    const own = [...metadataOf('controllers', target), ...(dynamic?.controllers ?? [])] as Class[];
    own.forEach((controller) => controllers.add(controller));
    waiting.push(...([...metadataOf('imports', target), ...(dynamic?.imports ?? [])] as ModuleEntry[]));
  }
  return [...controllers];
}

const plainTextTo = (method: string, handler: Handler): ExecutionContext =>
  ({
    getType: () => 'http',
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ method, headers: { 'content-type': 'text/plain' } }) }),
  }) as unknown as ExecutionContext;

function refusesPlainText(method: string, handler: Handler): boolean {
  try {
    new RequireJsonGuard().canActivate(plainTextTo(method, handler));
    return false;
  } catch (error: unknown) {
    if (error instanceof JsonRequiredError) return true;
    throw error;
  }
}

function isPublic(handler: Handler): boolean {
  const permissions = metadataOf(PERMISSIONS_METADATA_KEY, handler);
  return permissions.length === 0 || permissions.includes(Permission.Public);
}

const joined = (...parts: readonly string[]): string =>
  `/${parts.join('/')}`.replaceAll(/\/+/gu, '/').replace(/(?<=.)\/$/u, '');

function writesOf(controller: Class): WriteRoute[] {
  const prototype = controller.prototype as Record<string, Handler>;
  return new MetadataScanner().getAllMethodNames(prototype).flatMap((name) => {
    const handler = prototype[name] as Handler;
    const verb = Reflect.getMetadata('method', handler) as RequestMethod | undefined;
    if (verb === undefined || SAFE.has(verb)) return [];
    const method = RequestMethod[verb];
    return pathsOf(controller).flatMap((prefix) =>
      pathsOf(handler).map((suffix) => {
        const path = joined(prefix, suffix);
        const takesOnlyJson = refusesPlainText(method, handler);
        return { route: `${method} ${path}`, method, path, isPublic: isPublic(handler), takesOnlyJson };
      }),
    );
  });
}

/** Every route of `controllers` whose method is not a safe one, sorted. */
export const writeRoutesOf = (controllers: readonly Class[]): WriteRoute[] =>
  controllers.flatMap(writesOf).sort((a, b) => a.route.localeCompare(b.route));
