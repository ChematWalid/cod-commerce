export { TeamPlugin, type TeamPluginOptions } from './team.plugin';
export {
  type AdoptionResult,
  type MemberConvergeReport,
  TeamConvergeService,
} from './application/converge-members.service';
export { type MemberConvergeFailure, TeamConvergeFailedError } from './domain/converge-failure';
export { asOperationContext } from './domain/ports/operation-context';
export { BaseSalariesReader, type BaseSalary } from './infrastructure/base-salaries.reader';
export { MemberNamesReader } from './infrastructure/member-names.reader';
// Distribution (P4.S4, D4408) reads the members it may hand orders, with where they may see them.
export {
  type AssignableMemberRecord,
  AssignableMembersReader,
  AssignableMembersScopeError,
  type OrdersViewAccess,
} from './infrastructure/assignable-members.reader';
