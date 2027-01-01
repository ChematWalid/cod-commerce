import {
  emailSchema,
  type InviteMemberInput,
  SALARY_MAX_DZD,
  type StoreAccessKind,
  type TeamEmailLocale,
  type UpdateMemberInput,
} from '@cod/shared';

export interface MemberGrantDraft {
  readonly roleIds: readonly string[];
  readonly storeAccess: StoreAccessKind;
  readonly storeIds: readonly string[];
  readonly baseSalary: string | null;
  readonly commissionConfigIds: readonly string[];
}

export interface InviteDraft extends MemberGrantDraft {
  readonly email: string;
}

export type InviteField = 'email' | 'roleIds' | 'storeIds' | 'baseSalary';

export type InviteErrors = Partial<Record<InviteField, string>>;

const EMAIL_ERROR_ID = 'team.invite-error-email';
const ROLES_ERROR_ID = 'team.invite-error-roles';
const STORES_ERROR_ID = 'team.invite-error-stores';
const SALARY_ERROR_ID = 'team.invite-error-salary';

const WHOLE_DZD = /^\d+$/;

export function emptyInviteDraft(canSetSalary: boolean): InviteDraft {
  const baseSalary = canSetSalary ? '' : null;
  return { email: '', roleIds: [], storeAccess: 'all', storeIds: [], baseSalary, commissionConfigIds: [] };
}

export function salaryOf(text: string | null): number | null {
  const trimmed = text?.trim() ?? '';
  if (!WHOLE_DZD.test(trimmed)) return null;
  const amount = Number(trimmed);
  return amount <= SALARY_MAX_DZD ? amount : null;
}

export function grantErrorsOf(draft: MemberGrantDraft): InviteErrors {
  const errors: { -readonly [K in InviteField]?: string } = {};
  if (draft.roleIds.length === 0) errors.roleIds = ROLES_ERROR_ID;
  if (draft.storeAccess === 'selected' && draft.storeIds.length === 0) errors.storeIds = STORES_ERROR_ID;
  if (draft.baseSalary !== null && salaryOf(draft.baseSalary) === null) errors.baseSalary = SALARY_ERROR_ID;
  return errors;
}

export function inviteErrorsOf(draft: InviteDraft): InviteErrors {
  const email = emailSchema.safeParse(draft.email).success ? {} : { email: EMAIL_ERROR_ID };
  return { ...email, ...grantErrorsOf(draft) };
}

const hasNoErrors = (errors: InviteErrors): boolean => Object.keys(errors).length === 0;

function grantInputOf(draft: MemberGrantDraft) {
  return {
    roleIds: [...draft.roleIds],
    storeAccess: draft.storeAccess,
    storeIds: draft.storeAccess === 'all' ? [] : [...draft.storeIds],
    commissionConfigIds: [...draft.commissionConfigIds],
  };
}

export function inviteInputOf(draft: InviteDraft, locale: TeamEmailLocale): InviteMemberInput | null {
  if (!hasNoErrors(inviteErrorsOf(draft))) return null;
  const salary = salaryOf(draft.baseSalary);
  const pay = salary === null ? {} : { baseSalary: salary };
  return { email: emailSchema.parse(draft.email), ...grantInputOf(draft), ...pay, locale };
}

const sameSet = (left: readonly string[], right: readonly string[]): boolean => {
  const set = new Set(left);
  return set.size === new Set(right).size && right.every((id) => set.has(id));
};

const sameStores = (initial: MemberGrantDraft, draft: MemberGrantDraft): boolean =>
  initial.storeAccess === draft.storeAccess &&
  (draft.storeAccess === 'all' || sameSet(initial.storeIds, draft.storeIds));

export function editErrorsOf(initial: MemberGrantDraft, draft: MemberGrantDraft): InviteErrors {
  const { roleIds, storeIds, baseSalary } = grantErrorsOf(draft);
  return {
    ...(roleIds === undefined || sameSet(initial.roleIds, draft.roleIds) ? {} : { roleIds }),
    ...(storeIds === undefined || sameStores(initial, draft) ? {} : { storeIds }),
    ...(baseSalary === undefined || initial.baseSalary === draft.baseSalary ? {} : { baseSalary }),
  };
}

export function memberUpdateInputOf(initial: MemberGrantDraft, draft: MemberGrantDraft): UpdateMemberInput | null {
  if (!hasNoErrors(editErrorsOf(initial, draft))) return null;
  const salary = salaryOf(draft.baseSalary);
  const full = grantInputOf(draft);
  const input: UpdateMemberInput = {
    ...(sameSet(initial.roleIds, draft.roleIds) ? {} : { roleIds: full.roleIds }),
    ...(sameStores(initial, draft) ? {} : { storeAccess: full.storeAccess, storeIds: full.storeIds }),
    ...(salary === null || salaryOf(initial.baseSalary) === salary ? {} : { baseSalary: salary }),
    ...(sameSet(initial.commissionConfigIds, draft.commissionConfigIds)
      ? {}
      : { commissionConfigIds: full.commissionConfigIds }),
  };
  return Object.keys(input).length === 0 ? null : input;
}
