export { RBAC_PERMISSION_DEFINITIONS } from './api/permission-definitions';
export { requirePermission } from './api/require-permission.decorator';
export { RequireJsonGuard } from './api/require-json.guard';
export { enginePermissionsFor } from './domain/engine-grants';
export { RbacPlugin } from './rbac.plugin';
export { requestOrigin, type RequestOrigin } from './api/request-origin';
export type { ActivityEntryInput } from './domain/activity';
export { ActivityRecordEvent } from './infrastructure/activity-record.event';
export { RbacConvergeService, type ConvergeReport } from './application/rbac-converge.service';
export { SESSION_FLUSH_SETTLE_MS } from './infrastructure/role-session-flusher';
export { RbacConvergeFailedError } from './domain/errors';
export {
  MemberAccessService,
  type MemberAccessActor,
  type MemberAccessView,
  type SetMemberAccessCommand,
} from './application/member-access.service';
export { CreateRoleService, type CreateRoleCommand } from './application/create-role.service';
export { asOperationContext } from './domain/ports/operation-context';
export { ACTIVITY_LOG_SCHEMA } from './infrastructure/activity-log-schema';
