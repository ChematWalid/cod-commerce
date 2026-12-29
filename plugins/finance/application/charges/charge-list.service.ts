import type { TenantScope } from '@cod/shared';
import type { ChargeEntry } from '../../domain/charges/charge';
import { type Page, pageOf, type PageWindow } from '../../domain/page';
import { type ChargePorts, requireCarrier } from './charge-ports';

export interface ChargesPage extends Page<ChargeEntry> {
  readonly open: string;
}

export class ChargeListService {
  constructor(private readonly ports: ChargePorts) {}

  async page(scope: TenantScope, carrierAccountId: string, { after, limit }: PageWindow): Promise<ChargesPage> {
    const { carriers, charges } = this.ports;
    await requireCarrier(carriers, scope, carrierAccountId);
    const found = await charges.newestFirst(scope, carrierAccountId, { after, limit: limit + 1 });
    return { ...pageOf(found, limit), open: String((await charges.open(scope, carrierAccountId)).amount) };
  }
}
