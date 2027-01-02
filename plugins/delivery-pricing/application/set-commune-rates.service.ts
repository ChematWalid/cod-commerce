import type { DeliveryFeeCommuneRatesInput, WilayaCode } from '@cod/shared';
import { InvalidDeliveryFeeInputError } from '../domain/errors';
import type { CommuneRateRow, FeeGroupRecord } from '../domain/fee-group';
import { mergeCommuneRow } from '../domain/override-rules';
import type { CommuneRowsChange } from '../domain/ports/fee-group-repository.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';
import { withLockedGroup } from './locked-group';

/** The rows a merge writes: each named commune merged with its stored row, or removed when nothing is left. */
function changeOf(
  stored: readonly CommuneRateRow[],
  provinceCode: WilayaCode,
  input: DeliveryFeeCommuneRatesInput,
): CommuneRowsChange {
  const byCommune = new Map(stored.map((row) => [row.codeOns, row]));
  const upserts: CommuneRateRow[] = [];
  const removals: number[] = [];
  for (const edit of input.rows) {
    const merged = mergeCommuneRow(byCommune.get(edit.codeOns), provinceCode, edit);
    if (merged !== null) upserts.push(merged);
    else if (byCommune.has(edit.codeOns)) removals.push(edit.codeOns);
  }
  return { upserts, removals };
}

/**
 * `setDeliveryFeeCommuneRates` (D3125): merges the named communes of one wilaya into a fee group, writing only their
 * overrides and switches; communes not named stay as they are and bases are never written.
 */
export class SetCommuneRatesService {
  constructor(private readonly ports: FeeGroupPorts) {}

  set(
    ctx: OperationContext,
    scope: StoreScope,
    rawId: string,
    input: DeliveryFeeCommuneRatesInput,
  ): Promise<FeeGroupRecord> {
    const target = { ports: this.ports, ctx, scope, rawId, expectedUpdatedAt: input.expectedUpdatedAt };
    return withLockedGroup(target, async (tx, group) => {
      await this.assertCommunesOf(input);
      const change = changeOf(group.communeRates, input.provinceCode, input);
      await this.ports.groups.writeCommuneRows(tx, scope, group.id, change);
    });
  }

  private async assertCommunesOf(input: DeliveryFeeCommuneRatesInput): Promise<void> {
    const towns = new Set(await this.ports.towns.townsOf(input.provinceCode));
    if (input.rows.some((row) => !towns.has(row.codeOns))) throw new InvalidDeliveryFeeInputError();
  }
}
