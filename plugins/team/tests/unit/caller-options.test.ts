import type { ClientIpResolver } from '@cod/plugin-rate-limit';
import { vendurePermissionName } from '@cod/shared';
import type { AdministratorService, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { TeamRequestActors } from '../../api/actor-of';

const actors = new TeamRequestActors({} as AdministratorService, {} as ClientIpResolver);

const callerHolding = (key: Parameters<typeof vendurePermissionName>[0]): RequestContext =>
  ({
    userHasPermissions: (names: readonly string[]) => names.includes(vendurePermissionName(key)),
  }) as unknown as RequestContext;

const NOTHING = { canSeeSalary: false, canEditMember: false, canEditSalary: false };

describe('what one permission lets a caller do with a member', () => {
  it.each([
    ['team.members.edit', { ...NOTHING, canEditMember: true }],
    ['team.salaries.view', { ...NOTHING, canSeeSalary: true }],
    ['team.salaries.edit', { ...NOTHING, canEditSalary: true }],
    ['team.salaries.pay', NOTHING],
  ] as const)('%s does its own job and no other', (key, options) => {
    expect(actors.editOptionsOf(callerHolding(key))).toEqual(options);
    expect(actors.viewOptionsOf(callerHolding(key))).toEqual({ canSeeSalary: options.canSeeSalary });
  });
});
