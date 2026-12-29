import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { RefundState, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, type SelectQueryBuilder } from 'typeorm';
import type { Due, DueEntry, NewDue, NewDueEntry } from '../../domain/dues/due';
import { DueMissingError } from '../../domain/dues/due-errors';
import { FinanceTransactionRequiredError } from '../../domain/errors';
import type { PageWindow } from '../../domain/page';
import type { Dues, RefundsFound } from '../../domain/ports/dues.port';
import { DueSignals } from './due.signals';
import { FinanceDueEntryEntity } from './finance-due-entry.entity';
import { FinanceDueEntity } from './finance-due.entity';
import { REFUND_STANDINGS_SQL, REFUND_STATE_SQL } from './refund-standings.sql';

const REFUND = 'buyer-refund';

const dueOf = ({ id, kind, storeId, codOrderId, returnId, dueAt }: FinanceDueEntity): Due => ({
  ...{ id, kind, storeId: String(storeId), codOrderId, returnId, dueAt },
});

const entryOf = (row: FinanceDueEntryEntity): DueEntry => ({
  ...{ id: row.id, dueId: row.dueId, kind: row.kind, amount: row.amount === null ? null : Number(row.amount) },
  ...{ walletId: row.walletId, method: row.method, occurredAt: row.occurredAt, correctsId: row.correctsId },
  ...{ actorId: row.actorId === null ? null : String(row.actorId), note: row.note },
});

@Injectable()
export class DueRepository implements Dues {
  private readonly dues: TenantRepository<FinanceDueEntity>;
  private readonly entries: TenantRepository<FinanceDueEntryEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly signals: DueSignals,
  ) {
    this.dues = repositories.for(FinanceDueEntity);
    this.entries = repositories.for(FinanceDueEntryEntity);
  }

  async lockRefund(tx: TenantScope, id: string): Promise<Due | null> {
    return this.locked(this.refunds(tx).andWhere('due.id = :id', { id }));
  }

  async lockRefundOf(
    tx: TenantScope,
    { codOrderId, returnId }: Pick<Due, 'codOrderId' | 'returnId'>,
  ): Promise<Due | null> {
    const refunds = this.refunds(tx);
    return this.locked(
      returnId === null
        ? refunds.andWhere('due.codOrderId = :codOrderId AND due.returnId IS NULL', { codOrderId })
        : refunds.andWhere('due.returnId = :returnId', { returnId }),
    );
  }

  async openRefund(tx: TenantScope, refund: Omit<NewDue, 'kind'>): Promise<Due> {
    if (!this.dues.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const { storeId, codOrderId, returnId, dueAt } = refund;
    await this.dues.insertAbsent(tx, [
      { id: this.ids.next(), kind: REFUND, storeId, codOrderId, returnId, dueAt, createdAt: new Date() },
    ]);
    const due = await this.lockRefundOf(tx, refund);
    if (due === null) throw new DueMissingError();
    return due;
  }

  async entriesOf(scope: TenantScope, dueId: string): Promise<readonly DueEntry[]> {
    return (await this.entries.find(scope, { where: { dueId }, order: { sequence: 'ASC' } })).map(entryOf);
  }

  async append(tx: TenantScope, due: Due, { amount, ...facts }: NewDueEntry): Promise<string> {
    if (!this.entries.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const { id: dueId, kind, storeId, codOrderId, returnId } = due;
    const [last] = await this.entries.find(tx, { where: { dueId }, order: { sequence: 'DESC' }, take: 1 });
    const [id, sequence] = [this.ids.next(), (last?.sequence ?? 0) + 1];
    await this.entries.insert(tx, {
      ...{ ...facts, id, dueId, storeId, sequence, createdAt: new Date() },
      amount: amount === null ? null : String(amount),
    });
    await this.signals.recorded(tx, {
      ...{ kind, entry: facts.kind, dueId, entryId: id, storeId, codOrderId, returnId, amount },
    });
    return id;
  }

  async oldestFirst(scope: TenantScope, state: RefundState, { after, limit }: PageWindow): Promise<RefundsFound> {
    const page = this.listed(scope, state).orderBy('due.dueAt', 'ASC').addOrderBy('due.id', 'ASC').limit(limit);
    if (after !== undefined) {
      page.andWhere('(due.dueAt, due.id) > (CAST(:afterAt AS timestamptz), CAST(:afterId AS bigint))', {
        ...{ afterAt: after.occurredAt, afterId: after.id },
      });
    }
    const refunds = (await page.getMany()).map(dueOf);
    const entries = await this.entries.find(scope, {
      where: { dueId: In(refunds.map(({ id }) => id)) },
      order: { sequence: 'ASC' },
    });
    return { refunds, entries: entries.map(entryOf) };
  }

  async leftIn(scope: TenantScope, state: RefundState): Promise<bigint> {
    const sum = await this.listed(scope, state)
      .select('COALESCE(SUM(standing."left"), 0)', 'left')
      .getRawOne<{ readonly left: string }>();
    return BigInt(sum?.left ?? 0);
  }

  private refunds(scope: TenantScope): SelectQueryBuilder<FinanceDueEntity> {
    return tenantQuery(scope, this.dues, 'due').andWhere('due.kind = :kind', { kind: REFUND });
  }

  private listed(scope: TenantScope, state: RefundState): SelectQueryBuilder<FinanceDueEntity> {
    return this.refunds(scope)
      .innerJoin(REFUND_STANDINGS_SQL, 'standing', 'standing."dueId" = due.id')
      .andWhere(REFUND_STATE_SQL[state])
      .setParameters({ standingBusinessId: scope.businessId });
  }

  private async locked(refund: SelectQueryBuilder<FinanceDueEntity>): Promise<Due | null> {
    const row = await refund.setLock('pessimistic_write').getOne();
    return row === null ? null : dueOf(row);
  }
}
