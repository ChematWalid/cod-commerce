import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import type { ParcelRecord } from '../domain/parcel';
import type { CarrierWord, UnconfirmedParcels, UnconfirmedQuery } from '../domain/ports/takeover.port';
import { ParcelEntity } from './parcel.entity';
import { parcelSettledAsNoneSql, parcelUnconfirmedSql } from './parcel-in-doubt.sql';
import { recordOf } from './parcel.repository';

const SETTLED_AS_NONE = parcelSettledAsNoneSql('"parcel"', {
  answeredSince: ':noneAnsweredBefore',
  settledAfterMs: ':settledAfterMs',
});

@Injectable()
export class UnconfirmedParcelRepository implements UnconfirmedParcels {
  private readonly parcels: TenantRepository<ParcelEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.parcels = repositories.for(ParcelEntity);
  }

  async unconfirmed(
    scope: TenantScope,
    carrierAccountId: string,
    query: UnconfirmedQuery & { readonly numbers: readonly string[]; readonly answeredBefore?: Date },
  ): Promise<readonly ParcelRecord[]> {
    const { askedBefore, answeredBefore, since, limit, numbers, noneAnsweredBefore, settledAfterMs } = query;
    const asked = this.ofAccount(scope, carrierAccountId)
      .andWhere('parcel.stateAt > :since', { since })
      .andWhere('(parcel.foundNumber IS NULL OR parcel.foundNumber IN (:...numbers))', { numbers: [...numbers] })
      .andWhere(
        `(parcel.lookupAt IS NULL OR parcel.lookupAt < :askedBefore
          OR (parcel.foundNumber IS NOT NULL AND parcel.nextAttemptAt >= parcel.lookupAt))`,
        { askedBefore },
      )
      .andWhere(`NOT ${SETTLED_AS_NONE}`, { noneAnsweredBefore, settledAfterMs });
    if (answeredBefore !== undefined) {
      asked.andWhere('(parcel.nextAttemptAt IS NULL OR parcel.nextAttemptAt < :answeredBefore)', { answeredBefore });
    }
    const rows = await asked
      .orderBy('parcel.foundNumber', 'ASC', 'NULLS LAST')
      .addOrderBy('parcel.lookupAt', 'ASC', 'NULLS FIRST')
      .limit(limit)
      .getMany();
    return rows.map(recordOf);
  }

  async handledAmong(
    scope: TenantScope,
    carrierAccountId: string,
    numbers: readonly string[],
  ): Promise<readonly string[]> {
    const rows = await tenantQuery(scope, this.parcels, 'parcel')
      .select('parcel.foundNumber', 'foundNumber')
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .andWhere(`parcel.state = 'failed' AND parcel.callStartedAt IS NOT NULL AND parcel.trackingNumber IS NULL`)
      .andWhere('parcel.handledAt IS NOT NULL AND parcel.foundNumber IN (:...numbers)', { numbers: [...numbers] })
      .getRawMany<{ foundNumber: string }>();
    return rows.map(({ foundNumber }) => foundNumber);
  }

  async asked(scope: TenantScope, id: string, at: Date, word: CarrierWord): Promise<void> {
    const answered = word === 'answered' ? { nextAttemptAt: at } : {};
    await this.parcels.update(scope, { id, state: 'failed' }, { lookupAt: at, ...answered });
  }

  lookupsUnansweredSince(scope: TenantScope, carrierAccountId: string, since: Date): Promise<number> {
    return this.ofAccount(scope, carrierAccountId)
      .andWhere('parcel.lookupAt > :since', { since })
      .andWhere('(parcel.nextAttemptAt IS NULL OR parcel.nextAttemptAt < parcel.lookupAt)')
      .getCount();
  }

  private ofAccount(scope: TenantScope, carrierAccountId: string): SelectQueryBuilder<ParcelEntity> {
    return tenantQuery(scope, this.parcels, 'parcel')
      .andWhere(parcelUnconfirmedSql('"parcel"'))
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId });
  }
}
