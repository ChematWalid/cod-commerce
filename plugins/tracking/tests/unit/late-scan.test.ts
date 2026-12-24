import { type TenantScope, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { LateScanFailedError, LateScanService } from '../../application/late-scan.service';

const scopeOf = (id: string): TenantScope => ({ businessId: toBusinessId(id) });
const now = new Date('2026-12-22T12:00:00Z');

describe('the late-parcel scan', () => {
  it('reads every page, repeats a full batch and goes on past a failing business', async () => {
    // Arrange
    const failed: string[] = [];
    let toFlag = 700;
    const scan = new LateScanService({
      businesses: {
        after: (id) =>
          Promise.resolve(id === undefined ? { scopes: [scopeOf('1')], nextAfter: '1' } : { scopes: [scopeOf('2')] }),
      },
      parcels: {
        flag: (scope, { status, before, limit }) => {
          if (scope.businessId === '1') return Promise.reject(new Error('broken'));
          if (status !== 'to-desk') return Promise.resolve(0);
          expect(before).toEqual(new Date('2026-12-20T12:00:00Z'));
          const flagged = Math.min(limit, toFlag);
          toFlag -= flagged;
          return Promise.resolve(flagged);
        },
      },
      signals: { failed: (businessId) => failed.push(businessId), flagged: () => undefined },
    });

    // Act
    const run = scan.run(now);

    // Assert
    await expect(run).rejects.toThrow(LateScanFailedError);
    expect(toFlag).toBe(0);
    expect(failed).toEqual(['1']);
  });

  it('fails the run when businesses failed, and not when there is none', async () => {
    // Arrange
    const scanOver = (scopes: readonly TenantScope[]) =>
      new LateScanService({
        businesses: { after: () => Promise.resolve({ scopes }) },
        parcels: { flag: () => Promise.reject(new Error('broken')) },
        signals: { failed: () => undefined, flagged: () => undefined },
      });

    // Act + Assert
    await expect(scanOver([scopeOf('1'), scopeOf('2')]).run(now)).rejects.toThrow(LateScanFailedError);
    await expect(scanOver([]).run(now)).resolves.toEqual({ businesses: 0, flagged: 0, failed: 0 });
  });
});
