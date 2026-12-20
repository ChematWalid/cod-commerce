import { type AcceptRisk, type IntakeHoldReason, type SpamGateVerdict, toBusinessId, toStoreId } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import type { SpamGate } from '../../domain/spam-gate';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { serviceWith } from '../support/intake-service';
import { A_CONTEXT } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const SIGNALS = { client: { ip: '198.51.100.7', signer: 'test' }, receivedAt: new Date('2026-11-28T12:00:00Z') };
const RISK: AcceptRisk = { level: 'suspicious', reasons: [{ code: 'RULE', params: { ruleId: '73' } }] };

const gateAnswering = (verdict: SpamGateVerdict): SpamGate => ({ evaluate: () => Promise.resolve(verdict) });

/** Places one submit through the service and answers the placement the transaction was handed. */
async function placementOf(
  verdict: SpamGateVerdict,
  overBuckets: readonly IntakeHoldReason[] = [],
): Promise<Placement> {
  const place = vi.spyOn(IntakeTransaction.prototype, 'place');
  const fakes = { gate: gateAnswering(verdict), overBuckets };
  const result = await serviceWith([], { ok: true, token: aVerifiedToken() }, fakes).accept(
    A_CONTEXT,
    SCOPE,
    aDraft(),
    SIGNALS,
  );
  expect(result.kind).toBe('accepted');
  const placement = place.mock.calls[0]?.[1];
  if (placement === undefined) throw new Error('nothing was placed');
  return placement;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the gate's suspicious flag reaches the placement (D4605)", () => {
  it('carries the risk of a priced submit the gate accepts flagged', async () => {
    // Act
    const placement = await placementOf({ verdict: 'accept', risk: RISK });

    // Assert
    expect(placement.risk).toEqual(RISK);
  });

  it('carries the risk of a screened submit the gate accepts flagged before pricing', async () => {
    // Act
    const placement = await placementOf({ verdict: 'accept', risk: RISK }, ['RATE_LIMIT_IP']);

    // Assert
    expect(placement.risk).toEqual(RISK);
  });

  it('carries no risk for a plain accept', async () => {
    // Act
    const placement = await placementOf({ verdict: 'accept' });

    // Assert
    expect(placement.risk).toBeUndefined();
  });
});
