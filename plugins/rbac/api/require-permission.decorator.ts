import { TenantScoped } from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Reflector } from '@nestjs/core';
import { Allow, type Permission, PERMISSIONS_METADATA_KEY } from '@vendure/core';

type AllowDecorator = ReturnType<typeof Allow>;

const reflector = new Reflector();
const CONSTRUCTOR = 'constructor';

const functionNamesOf = (prototype: object): string[] =>
  Object.getOwnPropertyNames(prototype).filter(
    (name) => name !== CONSTRUCTOR && typeof Object.getOwnPropertyDescriptor(prototype, name)?.value === 'function',
  );

/** Nest also routes inherited methods, which the class form cannot decorate without changing the parent's handlers. */
function refuseInheritedFunctions(prototype: object): void {
  let parent = Object.getPrototypeOf(prototype) as object | null;
  while (parent !== null && parent !== Object.prototype) {
    const [inherited] = functionNamesOf(parent);
    if (inherited !== undefined) {
      throw new Error(`requirePermission on a class cannot guard the inherited method ${inherited}`);
    }
    parent = Object.getPrototypeOf(parent) as object | null;
  }
}

/**
 * Vendure's `AuthGuard` reads `@Allow` from the handler only: on a class it is ignored and the handlers become
 * public. So the class form writes it on each handler, leaving one that declares its own.
 */
function allowEveryHandler(prototype: object, allow: AllowDecorator): void {
  refuseInheritedFunctions(prototype);
  for (const name of functionNamesOf(prototype)) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, name) as PropertyDescriptor;
    if (reflector.get<unknown>(PERMISSIONS_METADATA_KEY, descriptor.value as () => unknown) === undefined) {
      allow(prototype, name, descriptor);
    }
  }
}

/**
 * Requires the catalog permission on the active store and a tenant, on a resolver or controller method or on a
 * whole class (D58). Vendure's check on the active channel is the per-store check; a platform superadmin passes it
 * but has no tenant, so it fails closed. The consuming plugin must import `TenancyPlugin`.
 * Warning: on a class, a handler's own `@Allow`, even `@Allow(Permission.Public)`, survives and wins.
 */
export const requirePermission = (key: PermissionKey): MethodDecorator & ClassDecorator => requireOneOf([key]);

/** {@link requirePermission} for a handler that a caller with any one of the permissions may use. */
export const requireAnyPermission = (
  ...keys: readonly [PermissionKey, PermissionKey, ...PermissionKey[]]
): MethodDecorator & ClassDecorator => requireOneOf(keys);

function requireOneOf(anyOf: readonly PermissionKey[]): MethodDecorator & ClassDecorator {
  // Custom permissions extend the enum at runtime only, so the compiler cannot know this name.
  const allow = Allow(...anyOf.map((key) => vendurePermissionName(key) as unknown as Permission));
  const tenantScoped = TenantScoped();
  const decorate = (target: object, method?: string | symbol, descriptor?: PropertyDescriptor): void => {
    if (method === undefined || descriptor === undefined) {
      allowEveryHandler((target as { prototype: object }).prototype, allow);
      tenantScoped(target as never);
      return;
    }
    allow(target, method, descriptor);
    tenantScoped(target, method, descriptor);
  };
  return decorate;
}
