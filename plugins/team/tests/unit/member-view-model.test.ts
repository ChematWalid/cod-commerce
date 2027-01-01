import { describe, expect, it } from 'vitest';
import type { TeamMemberDto } from '../../dashboard/dto';
import {
  canInvite,
  canPaySalary,
  columnsFor,
  displayNameOf,
  editableFieldsOf,
  menuActionsOf,
  statusOf,
  storeAccessOf,
  tabsOf,
} from '../../dashboard/member-view-model';

const VIEW = 'team.members.view';
const INVITE = 'team.members.invite';
const EDIT = 'team.members.edit';
const REMOVE = 'team.members.remove';
const VIEW_ROLES = 'team.roles.view';
const VIEW_SALARIES = 'team.salaries.view';
const EDIT_SALARIES = 'team.salaries.edit';
const PAY_SALARIES = 'team.salaries.pay';
const EVERY_KEY: ReadonlySet<string> = new Set([
  VIEW,
  INVITE,
  EDIT,
  REMOVE,
  VIEW_ROLES,
  VIEW_SALARIES,
  EDIT_SALARIES,
  PAY_SALARIES,
]);
/** The signed-in caller's administrator id; `member()` defaults to another account ('12'). */
const SELF_ID = '3';

const member = (patch: Partial<TeamMemberDto> = {}): TeamMemberDto => ({
  id: '7000000000000000010',
  administratorId: '12',
  email: 'agent@example.test',
  name: 'Amina Saadi',
  status: 'active',
  tab: 'active',
  invitationExpired: false,
  roles: [{ id: '7000000000000000001', name: 'Order Manager' }],
  storeAccess: 'all',
  storeIds: [],
  storeNames: [],
  commissionConfigIds: [],
  baseSalary: 45_000,
  ordersCount: 0,
  maxOpenOrders: null,
  receivingOrders: true,
  invitedAt: null,
  joinedAt: '2026-11-01T10:00:00.000Z',
  ...patch,
});

describe('member view model', () => {
  it('shows the four tabs in order with the counts the server gave', () => {
    const tabs = tabsOf({ all: 6, active: 3, pending: 2, inactive: 1 });

    expect(tabs).toEqual([
      { tab: 'all', labelId: 'team.tab-all', count: 6 },
      { tab: 'active', labelId: 'team.tab-active', count: 3 },
      { tab: 'pending', labelId: 'team.tab-pending', count: 2 },
      { tab: 'inactive', labelId: 'team.tab-inactive', count: 1 },
    ]);
  });

  it.each([
    [{ status: 'active' as const }, 'team.status-active', 'active'],
    [{ status: 'invited' as const, tab: 'pending' as const }, 'team.status-pending', 'pending'],
    [
      { status: 'invited' as const, tab: 'pending' as const, invitationExpired: true },
      'team.status-expired',
      'expired',
    ],
    [{ status: 'inactive' as const, tab: 'inactive' as const }, 'team.status-inactive', 'inactive'],
  ])('labels %o as %s', (patch, labelId, tone) => {
    expect(statusOf(member(patch))).toEqual({ labelId, tone });
  });

  it('shows the salary column only to a holder of team.salaries.view (D6421)', () => {
    const withSalary = columnsFor(new Set([VIEW, VIEW_SALARIES]));
    const viewOnly = columnsFor(new Set([VIEW, EDIT, EDIT_SALARIES, PAY_SALARIES]));

    expect(withSalary).toEqual(['employee', 'roles', 'salary', 'status', 'orders', 'stores', 'joined', 'actions']);
    expect(viewOnly).not.toContain('salary');
    expect(viewOnly).toHaveLength(withSalary.length - 1);
  });

  it('offers an active member every action of an editor and remover', () => {
    const actions = menuActionsOf(member(), EVERY_KEY, SELF_ID);

    expect(actions).toEqual(['view', 'edit', 'set-limit', 'stop-receiving', 'deactivate', 'remove']);
    expect(canPaySalary(member(), EVERY_KEY, SELF_ID)).toBe(true);
  });

  it('offers resume instead of stop for a member not receiving orders', () => {
    const actions = menuActionsOf(member({ receivingOrders: false }), EVERY_KEY, SELF_ID);

    expect(actions).toContain('resume-receiving');
    expect(actions).not.toContain('stop-receiving');
  });

  it('offers a pending member only resend and revoke, and no pay', () => {
    const pending = member({ status: 'invited', tab: 'pending', administratorId: null, joinedAt: null });

    expect(menuActionsOf(pending, EVERY_KEY, SELF_ID)).toEqual(['view', 'resend', 'revoke']);
    expect(canPaySalary(pending, EVERY_KEY, SELF_ID)).toBe(false);
  });

  it('offers an inactive member reactivate and remove, and no pay', () => {
    const inactive = member({ status: 'inactive', tab: 'inactive' });

    expect(menuActionsOf(inactive, EVERY_KEY, SELF_ID)).toEqual(['view', 'reactivate', 'remove']);
    expect(canPaySalary(inactive, EVERY_KEY, SELF_ID)).toBe(false);
  });

  it('offers on the caller own row only what the server allows on oneself: no pay, edit, deactivate or remove', () => {
    const own = member({ administratorId: SELF_ID });

    const actions = menuActionsOf(own, EVERY_KEY, SELF_ID);

    expect(actions).toEqual(['view', 'set-limit', 'stop-receiving']);
    expect(canPaySalary(own, EVERY_KEY, SELF_ID)).toBe(false);
  });

  it('treats no row as the caller own while the session is still loading', () => {
    const own = member({ administratorId: SELF_ID });

    expect(menuActionsOf(own, EVERY_KEY, undefined)).toContain('deactivate');
    expect(canPaySalary(own, EVERY_KEY, undefined)).toBe(true);
  });

  it('offers a viewer nothing but the details', () => {
    const viewer: ReadonlySet<string> = new Set([VIEW]);

    expect(menuActionsOf(member(), viewer, SELF_ID)).toEqual(['view']);
    expect(menuActionsOf(member({ status: 'invited', tab: 'pending' }), viewer, SELF_ID)).toEqual(['view']);
    expect(canPaySalary(member(), viewer, SELF_ID)).toBe(false);
  });

  it('offers no Edit to an editor who cannot read the roles, since the dialog needs them', () => {
    const editor: ReadonlySet<string> = new Set([VIEW, EDIT]);

    expect(menuActionsOf(member(), editor, SELF_ID)).toEqual(['view', 'set-limit', 'stop-receiving', 'deactivate']);
    expect(menuActionsOf(member(), new Set([VIEW, EDIT, VIEW_ROLES]), SELF_ID)).toContain('edit');
  });

  it.each([
    ['team.members.edit with the roles', [EDIT, VIEW_ROLES], { grant: true, salary: false }],
    ['team.members.edit without the roles', [EDIT], { grant: false, salary: false }],
    ['team.salaries.edit alone', [EDIT_SALARIES], { grant: false, salary: true }],
    ['both', [EDIT, VIEW_ROLES, EDIT_SALARIES], { grant: true, salary: true }],
  ])('lets %s edit only its own fields', (_case, keys, fields) => {
    expect(editableFieldsOf(new Set(keys))).toEqual(fields);
  });

  it('offers a holder of team.salaries.edit alone Edit on an active member of someone else, and no other change', () => {
    const payroll: ReadonlySet<string> = new Set([VIEW, EDIT_SALARIES]);

    expect(menuActionsOf(member(), payroll, SELF_ID)).toEqual(['view', 'edit']);
    expect(menuActionsOf(member({ administratorId: SELF_ID }), payroll, SELF_ID)).toEqual(['view']);
    expect(menuActionsOf(member({ status: 'inactive', tab: 'inactive' }), payroll, SELF_ID)).toEqual(['view']);
  });

  it('offers Pay salary for team.salaries.pay alone, not for seeing, setting or editing', () => {
    expect(canPaySalary(member(), new Set([VIEW, PAY_SALARIES]), SELF_ID)).toBe(true);
    expect(canPaySalary(member(), new Set([VIEW, EDIT, VIEW_SALARIES, EDIT_SALARIES]), SELF_ID)).toBe(false);
  });

  it('offers Invite only to an inviter who can read the roles, and resend and revoke without them', () => {
    const inviter: ReadonlySet<string> = new Set([VIEW, INVITE]);

    expect(canInvite(inviter)).toBe(false);
    expect(canInvite(new Set([INVITE, VIEW_ROLES]))).toBe(true);
    expect(canInvite(new Set([VIEW_ROLES]))).toBe(false);
    expect(menuActionsOf(member({ status: 'invited', tab: 'pending' }), inviter, SELF_ID)).toEqual([
      'view',
      'resend',
      'revoke',
    ]);
  });

  it('names a member by name, or by address when the invitee has none yet', () => {
    expect(displayNameOf(member())).toBe('Amina Saadi');
    expect(displayNameOf(member({ name: null }))).toBe('agent@example.test');
  });

  it('describes the store access as all stores or the store names', () => {
    expect(storeAccessOf(member())).toEqual({ kind: 'all' });
    expect(storeAccessOf(member({ storeAccess: 'selected', storeNames: ['Alger', 'Oran'] }))).toEqual({
      kind: 'stores',
      names: ['Alger', 'Oran'],
    });
  });
});
