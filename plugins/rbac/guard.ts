/**
 * Entry point for the handler guards alone (D58). Another plugin's `api/` imports `requirePermission`, `requireAnyPermission`, `RequireJson`
 * (D4981) and `AcceptsOtherBody` (D6363) from here (architecture rule `rbac-guard-entry-api-only`); `index.ts` exports
 * services and stays closed to other plugins.
 */
export { requireAnyPermission, requirePermission } from './api/require-permission.decorator';
export { AcceptsOtherBody, RequireJson } from './api/require-json.guard';
