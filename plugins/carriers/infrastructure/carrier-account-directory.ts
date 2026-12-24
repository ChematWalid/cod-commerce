import { type BusinessId, toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { IsNull, type Repository } from 'typeorm';
import { WEBHOOK_KEY_PATTERN } from '../domain/constants';
import { CarrierAccountEntity } from './carrier-account.entity';

/** An account and its business: all a caller outside any tenant scope learns. */
export interface CarrierAccountRef {
  readonly accountId: string;
  readonly businessId: BusinessId;
}

/** An account the polling task asks about. */
export interface PollableAccount extends CarrierAccountRef {
  /** The catalogue key of its carrier. */
  readonly system: string;
}

/** The next page of the active accounts of `systems`; tenancy's `business` says which businesses are suspended. */
const ACTIVE_PAGE_SQL = `SELECT account."id", account."businessId", account."system"
  FROM "carrier_account" account
  JOIN "business" business ON business."id" = account."businessId" AND business."status" = 'active'
  WHERE account."system" = ANY($1) AND account."status" = 'active' AND account."deletedAt" IS NULL
    AND account."id" > $2
  ORDER BY account."id"
  LIMIT $3`;

/** The accounts whose prices are due, a sync under way first (what it read is kept for an hour), then the longest due. */
const PRICES_DUE_SQL = `SELECT account."id", account."businessId"
  FROM "carrier_account" account
  JOIN "business" business ON business."id" = account."businessId" AND business."status" = 'active'
  WHERE account."pricesDueAt" <= $1 AND account."deletedAt" IS NULL
  ORDER BY (account."pricesProblem" = 'rate_limited') IS TRUE DESC, account."pricesDueAt", account."id"
  LIMIT $2`;

const refOf = ({ id, businessId }: Pick<CarrierAccountEntity, 'id' | 'businessId'>): CarrierAccountRef => ({
  accountId: id,
  businessId: toBusinessId(businessId),
});

/**
 * The three reads of `carrier_account` across businesses (M8; a `RAW_DATA_ACCESS_FILES` entry): a webhook names its
 * account by a 128-bit key alone, the polling task walks every business, and the price sync finds the due
 * accounts. All select the ids only, the polling task the carrier's key too; everything
 * after runs in that business's scope.
 */
@Injectable()
export class CarrierAccountDirectory {
  private readonly accounts: Repository<CarrierAccountEntity>;

  constructor(connection: TransactionalConnection) {
    this.accounts = connection.rawConnection.getRepository(CarrierAccountEntity);
  }

  async byWebhookKey(system: string, webhookKey: string): Promise<CarrierAccountRef | null> {
    // TypeORM drops an undefined condition, which would answer some business's account.
    if (typeof webhookKey !== 'string' || !WEBHOOK_KEY_PATTERN.test(webhookKey)) return null;
    const row = await this.accounts.findOne({
      select: { id: true, businessId: true },
      where: { webhookKey, system, deletedAt: IsNull() },
    });
    return row === null ? null : refOf(row);
  }

  async pricesDue(now: Date, limit: number): Promise<CarrierAccountRef[]> {
    const rows = await this.accounts.query<Pick<CarrierAccountEntity, 'id' | 'businessId'>[]>(PRICES_DUE_SQL, [
      now,
      limit,
    ]);
    return rows.map(refOf);
  }

  async activeOf(systems: readonly string[], afterId: string, limit: number): Promise<PollableAccount[]> {
    const rows = await this.accounts.query<Pick<CarrierAccountEntity, 'id' | 'businessId' | 'system'>[]>(
      ACTIVE_PAGE_SQL,
      [systems, afterId, limit],
    );
    return rows.map((row) => ({ ...refOf(row), system: row.system }));
  }
}
