import { type BusinessId, toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { In, IsNull, MoreThan, type Repository } from 'typeorm';
import { CarrierAccountEntity } from './carrier-account.entity';

/** An account and its business: all a caller outside any tenant scope learns. */
export interface CarrierAccountRef {
  readonly accountId: string;
  readonly businessId: BusinessId;
}

const REF_COLUMNS = { id: true, businessId: true } as const;
const refOf = ({ id, businessId }: CarrierAccountEntity): CarrierAccountRef => ({
  accountId: id,
  businessId: toBusinessId(businessId),
});

/**
 * The two reads of `carrier_account` across businesses (M8; a `RAW_DATA_ACCESS_FILES` entry): a webhook names its
 * account by a 128-bit key alone, and the polling task walks every business. Both select the ids only; everything
 * after runs in that business's scope.
 */
@Injectable()
export class CarrierAccountDirectory {
  private readonly accounts: Repository<CarrierAccountEntity>;

  constructor(connection: TransactionalConnection) {
    this.accounts = connection.rawConnection.getRepository(CarrierAccountEntity);
  }

  async byWebhookKey(system: string, webhookKey: string): Promise<CarrierAccountRef | null> {
    const row = await this.accounts.findOne({
      select: REF_COLUMNS,
      where: { webhookKey, system, deletedAt: IsNull() },
    });
    return row === null ? null : refOf(row);
  }

  async activeOf(systems: readonly string[], afterId: string, limit: number): Promise<CarrierAccountRef[]> {
    const rows = await this.accounts.find({
      select: REF_COLUMNS,
      where: { system: In([...systems]), status: 'active', deletedAt: IsNull(), id: MoreThan(afterId) },
      order: { id: 'ASC' },
      take: limit,
    });
    return rows.map(refOf);
  }
}
