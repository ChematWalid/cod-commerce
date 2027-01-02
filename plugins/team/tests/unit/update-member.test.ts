import {
  ACTIVITY_ACTIONS,
  RBAC_ERROR_CODES,
  TEAM_ERROR_CODES,
  teamMemberActivityDiffSchema,
  toSnowflake,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UpdateMemberService } from '../../application/update-member.service';
import { RbacRefusal } from '../fakes/invitation-world';
import {
  activeMember,
  AGENT_ROLE,
  EVERY_EDIT,
  inactiveMember,
  managerOfA,
  type MemberActionWorld,
  memberActionWorld,
  OWNER_ID,
  OWNER_ROLE,
  S1,
  S2,
} from '../fakes/member-action-world';

const MEMBER = 30;
const OTHER_ROLE = toSnowflake('902');
let world: MemberActionWorld;
let service: UpdateMemberService;

beforeEach(() => {
  world = memberActionWorld();
  service = new UpdateMemberService(world.ports);
});

describe('UpdateMemberService.update', () => {
  it('changes roles through rbac inside the business lock and signs the member out after commit', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    // Act
    await service.update(world.ctx, managerOfA, { id: member.id, edit: { roleIds: [OTHER_ROLE] } }, EVERY_EDIT);

    // Assert
    expect(world.access.held.get(MEMBER)).toEqual({ roleIds: [OTHER_ROLE], storeAccess: 'selected', storeIds: [S1] });
    expect(world.log.indexOf('lock:101')).toBeLessThan(world.log.indexOf('setAccess'));
    expect(world.access.flushed).toEqual([[MEMBER]]);
  });

  it('stores salary and commissions and logs only the field names (D216)', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    // Act
    const view = await service.update(
      world.ctx,
      managerOfA,
      { id: member.id, edit: { baseSalary: 45_000, commissionConfigIds: [world.commissionId] } },
      { ...EVERY_EDIT, canSeeSalary: true },
    );

    // Assert
    expect(view).toMatchObject({ baseSalary: 45_000, commissionConfigIds: [world.commissionId] });
    expect(world.log).not.toContain('setAccess');
    const [row] = world.activity.rows;
    expect(row?.action).toBe(ACTIVITY_ACTIONS.MEMBER_UPDATED);
    expect(teamMemberActivityDiffSchema.parse(row?.diff).changedFields).toEqual(['baseSalary', 'commissionConfigIds']);
    expect(JSON.stringify(row)).not.toContain('45000');
  });

  it.each([{ baseSalary: 1 }, { commissionConfigIds: [] }])('refuses a self pay edit %j (D212)', async (edit) => {
    // Arrange
    const self = await activeMember(world, managerOfA.administratorId);

    // Act
    const change = service.update(world.ctx, managerOfA, { id: self.id, edit }, EVERY_EDIT);

    // Assert
    await expect(change).rejects.toMatchObject({ code: TEAM_ERROR_CODES.SELF_ACTION });
  });

  it('refuses a pay edit of a member whose grant the actor could not make (D60)', async () => {
    // Arrange
    const holder = await activeMember(world, MEMBER, { roleIds: [OWNER_ROLE], storeAccess: 'all', storeIds: [] });
    world.access.holderRefusal = new RbacRefusal(RBAC_ERROR_CODES.OWNER_RESTRICTED);

    // Act
    const change = service.update(world.ctx, managerOfA, { id: holder.id, edit: { baseSalary: 1 } }, EVERY_EDIT);

    // Assert
    await expect(change).rejects.toMatchObject({ code: RBAC_ERROR_CODES.OWNER_RESTRICTED });
    expect(world.members.rows[0]?.baseSalary).toBe(holder.baseSalary);
    expect(world.activity.rows).toEqual([]);
  });

  it('judges a deactivated member by its snapshot before a pay edit', async () => {
    // Arrange
    const member = await inactiveMember(world, MEMBER);

    // Act
    await service.update(world.ctx, managerOfA, { id: member.id, edit: { baseSalary: 2 } }, EVERY_EDIT);

    // Assert
    expect(world.log).toContain('assertMayChangeHolder');
    expect(world.members.rows[0]?.baseSalary).toBe(2);
  });

  it('refuses a pay edit of a deactivated Owner holder whose snapshot names a role deleted since (D60.7)', async () => {
    // Arrange
    const member = await inactiveMember(world, MEMBER, {
      roleIds: [OWNER_ROLE, toSnowflake('9999')],
      storeAccess: 'all',
      storeIds: [],
    });
    world.access.previewRefusal = new RbacRefusal(RBAC_ERROR_CODES.ROLE_NOT_FOUND);
    world.access.holderRefusal = new RbacRefusal(RBAC_ERROR_CODES.OWNER_RESTRICTED);

    // Act
    const change = service.update(world.ctx, managerOfA, { id: member.id, edit: { baseSalary: 2 } }, EVERY_EDIT);

    // Assert
    await expect(change).rejects.toMatchObject({ code: RBAC_ERROR_CODES.OWNER_RESTRICTED });
    expect(world.members.rows[0]?.baseSalary).toBe(member.baseSalary);
  });

  it('refuses a commission of no config of the business', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    // Act
    const change = service.update(
      world.ctx,
      managerOfA,
      {
        id: member.id,
        edit: { commissionConfigIds: [toSnowflake('77')] },
      },
      EVERY_EDIT,
    );

    // Assert
    await expect(change).rejects.toMatchObject({ code: TEAM_ERROR_CODES.COMMISSION_NOT_FOUND });
  });

  it('refuses to demote the business owner before asking rbac anything', async () => {
    // Arrange
    const owner = await activeMember(world, OWNER_ID, { roleIds: [OWNER_ROLE], storeAccess: 'all', storeIds: [] });

    // Act
    const change = service.update(world.ctx, managerOfA, { id: owner.id, edit: { roleIds: [AGENT_ROLE] } }, EVERY_EDIT);

    // Assert
    await expect(change).rejects.toMatchObject({ code: TEAM_ERROR_CODES.OWNER_PROTECTED });
    expect(world.log).not.toContain('setAccess');
  });

  it('refuses a grant beyond a store-limited actor reach (D211)', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    world.access.reach = { allStores: false, storeIds: [S1] };

    // Act
    const change = service.update(
      world.ctx,
      managerOfA,
      {
        id: member.id,
        edit: { storeAccess: 'selected', storeIds: [S1, S2] },
      },
      EVERY_EDIT,
    );

    // Assert
    await expect(change).rejects.toMatchObject({ code: TEAM_ERROR_CODES.INVALID_INPUT });
    expect(world.log).not.toContain('setAccess');
  });

  it('refuses to change the access of a deactivated member sideways (D204)', async () => {
    // Arrange
    const member = await inactiveMember(world, MEMBER);

    // Act
    const change = service.update(
      world.ctx,
      managerOfA,
      { id: member.id, edit: { roleIds: [OTHER_ROLE] } },
      EVERY_EDIT,
    );

    // Assert
    await expect(change).rejects.toMatchObject({ code: TEAM_ERROR_CODES.MEMBER_SUSPENDED });
  });

  it.each([
    ['a salary without its key', { baseSalary: 1 }, { canEditMember: true }],
    ['roles without team.members.edit', { roleIds: [OTHER_ROLE] }, { canEditSalary: true }],
    ['stores without team.members.edit', { storeAccess: 'all' as const }, { canEditSalary: true }],
    ['commissions without team.members.edit', { commissionConfigIds: [] }, { canEditSalary: true }],
    ['a salary and roles without the salary key', { baseSalary: 1, roleIds: [OTHER_ROLE] }, { canEditMember: true }],
    ['a salary and roles without the member key', { baseSalary: 1, roleIds: [OTHER_ROLE] }, { canEditSalary: true }],
    ['a salary when no key is named', { baseSalary: 1 }, {}],
  ])('refuses %s and writes nothing', async (_case, edit, options) => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    const before = [...world.members.rows];

    // Act
    const change = service.update(world.ctx, managerOfA, { id: member.id, edit }, options);

    // Assert
    await expect(change).rejects.toMatchObject({ code: TEAM_ERROR_CODES.FORBIDDEN });
    expect(world.members.rows).toEqual(before);
    expect(world.activity.rows).toEqual([]);
    expect(world.log).not.toContain('setAccess');
  });

  it('changes a salary for the salary key alone, and does not show it back', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    // Act
    const view = await service.update(
      world.ctx,
      managerOfA,
      { id: member.id, edit: { baseSalary: 45_000 } },
      { canEditSalary: true },
    );

    // Assert
    expect(world.members.rows[0]?.baseSalary).toBe(45_000);
    expect(view).not.toHaveProperty('baseSalary');
  });
});
