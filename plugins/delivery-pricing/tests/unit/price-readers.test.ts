import { vendurePermissionName } from '@cod/shared';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { FeeGroupActions } from '../../api/fee-group-actions';
import { FeeGroupCsvActions } from '../../api/fee-group-csv-actions';

const useCasesReached = vi.fn();
const unreachable = new Proxy({}, { get: useCasesReached }) as never;
const groups = new FeeGroupActions(unreachable, unreachable);
const files = new FeeGroupCsvActions(unreachable);
const VIEW = vendurePermissionName('delivery.pricing.view');
const withoutView = {
  userHasPermissions: (asked: readonly string[]) => !asked.includes(VIEW),
} as unknown as RequestContext;

describe('an answer that holds prices needs the permission to see them', () => {
  it.each([
    ['create', () => groups.create(withoutView, {})],
    ['save', () => groups.update(withoutView, '1', {})],
    ['set communes', () => groups.setCommuneRates(withoutView, '1', {} as never)],
    ['raise or lower', () => groups.adjustPrices(withoutView, '1', {})],
    ['price every commune', () => groups.setCommunePrices(withoutView, '1', '16', {})],
    ['copy', () => groups.duplicate(withoutView, '1', 'Copy')],
    [
      'preview an import',
      () => files.importBytes(withoutView, '1', new Uint8Array(), { dryRun: true, expectedUpdatedAt: undefined }),
    ],
  ])('refuses to %s without it, before anything is read', async (_label, call) => {
    await expect(call()).rejects.toBeInstanceOf(ForbiddenError);
    expect(useCasesReached).not.toHaveBeenCalled();
  });
});
