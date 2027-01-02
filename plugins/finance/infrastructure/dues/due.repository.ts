import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { DueKind, RefundState, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, type SelectQueryBuilder } from 'typeorm';
import type { Compensation, LostParcel } from '../../domain/dues/compensation';
import type { Due, DueEntry, NewDue, NewDueEntry } from '../../domain/dues/due';
import { CompensationParcelMissingError, DueMissingError } from '../../domain/dues/due-errors';
import { FinanceTransactionRequiredError } from '../../domain/errors';
import type { PageWindow } from '../../domain/page';
import type {
  AddedUpState,
  CompensationsAsked,
  CompensationsFound,
  Dues,
  OpenedCompensation,
  RefundsFound,
} from '../../domain/ports/dues.port';
import type { DueWindow, OwedRefunds } from '../../domain/ports/owed-refunds.port';
import { COMPENSATION_STANDINGS_SQL, COMPENSATION_STATE_SQL } from './compensation-standings.sql';
import { type DueFacts, DueSignals } from './due.signals';
import { FinanceDueEntryEntity } from './finance-due-entry.entity';
import { FinanceDueEntity } from './finance-due.entity';
import { ADDED_UP_ONCE_SQL, REFUND_STANDINGS_SQL, REFUND_STATE_SQL } from './refund-standings.sql';

const REFUND = 'buyer-refund';
const COMPENSATION = 'carrier-compensation';

const dueOf = ({ id, kind, storeId, codOrderId, returnId, dueAt }: FinanceDueEntity): Due => ({
  ...{ id, kind, storeId: String(storeId), codOrderId, returnId, dueAt },
});

function compensationOf(row: FinanceDueEntity): Compensation {
  const { parcelId, carrierAccountId } = row;
  if (parcelId === null || carrierAccountId === null) throw new CompensationParcelMissingError();
  return { ...dueOf(row), parcelId, carrierAccountId };
}

const factsOf = ({ id: dueId, kind, storeId, codOrderId, returnId }: Due): DueFacts => ({
  ...{ kind, dueId, storeId, codOrderId, returnId },
});

const entryOf = (row: FinanceDueEntryEntity): DueEntry => ({
  ...{ id: row.id, dueId: row.dueId, kind: row.kind, amount: row.amount === null ? null : Number(row.amount) },
  ...{ walletId: row.walletId, method: row.method, occurredAt: row.occurredAt, correctsId: row.correctsId },
  ...{ actorId: row.actorId === null ? null : String(row.actorId), note: row.note },
});

function oldestIn(
  listed: SelectQueryBuilder<FinanceDueEntity>,
  { after, limit }: PageWindow,
): SelectQueryBuilder<FinanceDueEntity> {
  const page = listed
    .orderBy('standing."isAhead"', 'DESC')
    .addOrderBy('due.dueAt', 'ASC')
    .addOrderBy('due.id', 'ASC')
    .limit(limit);
  if (after === undefined) return page;
  const { occurredAt: afterAt, id: afterId, isAhead = false } = after;
  return page.andWhere(
    '(NOT standing."isAhead", due.dueAt, due.id) > (:isAfterAhead, CAST(:afterAt AS timestamptz), CAST(:afterId AS bigint))',
    { isAfterAhead: !isAhead, afterAt, afterId },
  );
}

async function sumOf(
  listed: SelectQueryBuilder<FinanceDueEntity>,
  column: 'left' | 'leftInAll' = 'left',
): Promise<bigint> {
  const sum = await listed
    .select(`COALESCE(SUM(standing."${column}"), 0)`, 'left')
    .getRawOne<{ readonly left: string }>();
  return BigInt(sum?.left ?? 0);
}

@Injectable()
export class DueRepository implements Dues, OwedRefunds {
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

  async findRefund(scope: TenantScope, id: string): Promise<Due | null> {
    const row = await this.refunds(scope).andWhere('due.id = :id', { id }).getOne();
    return row === null ? null : dueOf(row);
  }

  async lockRefund(tx: TenantScope, id: string): Promise<Due | null> {
    return this.locked(this.refunds(tx).andWhere('due.id = :id', { id }), dueOf);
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
      dueOf,
    );
  }

  async openRefund(tx: TenantScope, refund: Omit<NewDue, 'kind'>): Promise<Due> {
    if (!this.dues.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const { storeId, codOrderId, returnId, dueAt } = refund;
    const id = this.ids.next();
    await this.dues.insertAbsent(tx, [
      { id, kind: REFUND, storeId, codOrderId, returnId, dueAt, createdAt: new Date() },
    ]);
    const due = await this.lockRefundOf(tx, refund);
    if (due === null) throw new DueMissingError();
    if (due.id === id) await this.signals.opened(tx, factsOf(due));
    return due;
  }

  async entriesOf(scope: TenantScope, dueId: string): Promise<readonly DueEntry[]> {
    return (await this.entries.find(scope, { where: { dueId }, order: { sequence: 'ASC' } })).map(entryOf);
  }

  async append(tx: TenantScope, due: Due, { amount, ...facts }: NewDueEntry): Promise<string> {
    if (!this.entries.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const { id: dueId, storeId } = due;
    const [last] = await this.entries.find(tx, { where: { dueId }, order: { sequence: 'DESC' }, take: 1 });
    const [id, sequence] = [this.ids.next(), (last?.sequence ?? 0) + 1];
    await this.entries.insert(tx, {
      ...{ ...facts, id, dueId, storeId, sequence, createdAt: new Date() },
      amount: amount === null ? null : String(amount),
    });
    await this.signals.recorded(tx, {
      ...{ ...factsOf(due), entry: facts.kind, entryId: id, amount },
    });
    return id;
  }

  async oldestFirst(scope: TenantScope, state: RefundState, window: PageWindow): Promise<RefundsFound> {
    const listed = this.standing(scope).andWhere(REFUND_STATE_SQL[state]);
    return this.found(scope, await oldestIn(listed, window).getMany());
  }

  async refundsOfOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<RefundsFound> {
    const ofOrders = this.refunds(scope).andWhere('due.codOrderId = ANY(:codOrderIds)', { codOrderIds });
    return this.found(scope, await ofOrders.getMany());
  }

  leftIn(scope: TenantScope, state: AddedUpState): Promise<bigint> {
    return sumOf(this.standing(scope).andWhere(ADDED_UP_ONCE_SQL[state]), 'leftInAll');
  }

  owedCount(scope: TenantScope, { from, before, storeId }: DueWindow): Promise<number> {
    const owed = this.standing(scope)
      .andWhere(REFUND_STATE_SQL.owed)
      .andWhere('due.dueAt >= :from AND due.dueAt < :before', { from, before });
    if (storeId !== undefined) owed.andWhere('due.storeId = :storeId', { storeId });
    return owed.getCount();
  }

  async openCompensation(tx: TenantScope, lost: LostParcel): Promise<OpenedCompensation> {
    if (!this.dues.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const { lostAt: dueAt, ...parcel } = lost;
    const id = this.ids.next();
    await this.dues.insertAbsent(tx, [{ ...parcel, id, kind: COMPENSATION, dueAt, createdAt: new Date() }]);
    const { endId } = lost;
    const ofEnd = this.compensations(tx).andWhere('due.endId = :endId', { endId });
    const compensation = await this.locked(ofEnd, compensationOf);
    if (compensation === null) throw new DueMissingError();
    const isNew = compensation.id === id;
    if (isNew) await this.signals.opened(tx, factsOf(compensation));
    return { compensation, isNew };
  }

  async findCompensation(scope: TenantScope, id: string): Promise<Compensation | null> {
    const row = await this.compensations(scope).andWhere('due.id = :id', { id }).getOne();
    return row === null ? null : compensationOf(row);
  }

  lockCompensation(tx: TenantScope, id: string): Promise<Compensation | null> {
    return this.locked(this.compensations(tx).andWhere('due.id = :id', { id }), compensationOf);
  }

  async compensationsOldestFirst(
    scope: TenantScope,
    asked: CompensationsAsked,
    window: PageWindow,
  ): Promise<CompensationsFound> {
    const compensations = await oldestIn(this.listedCompensations(scope, asked), window).getMany();
    return {
      compensations: compensations.map(compensationOf),
      entries: await this.entriesOfAll(scope, compensations),
    };
  }

  leftInCompensations(scope: TenantScope, asked: CompensationsAsked): Promise<bigint> {
    return sumOf(this.listedCompensations(scope, asked));
  }

  private async found(scope: TenantScope, refunds: readonly FinanceDueEntity[]): Promise<RefundsFound> {
    return { refunds: refunds.map(dueOf), entries: await this.entriesOfAll(scope, refunds) };
  }

  private async entriesOfAll(scope: TenantScope, dues: readonly FinanceDueEntity[]): Promise<readonly DueEntry[]> {
    const where = { dueId: In(dues.map(({ id }) => id)) };
    return (await this.entries.find(scope, { where, order: { sequence: 'ASC' } })).map(entryOf);
  }

  private ofKind(scope: TenantScope, kind: DueKind): SelectQueryBuilder<FinanceDueEntity> {
    return tenantQuery(scope, this.dues, 'due').andWhere('due.kind = :kind', { kind });
  }

  private refunds(scope: TenantScope): SelectQueryBuilder<FinanceDueEntity> {
    return this.ofKind(scope, REFUND);
  }

  private compensations(scope: TenantScope): SelectQueryBuilder<FinanceDueEntity> {
    return this.ofKind(scope, COMPENSATION);
  }

  private listedCompensations(scope: TenantScope, asked: CompensationsAsked): SelectQueryBuilder<FinanceDueEntity> {
    const listed = this.compensations(scope)
      .innerJoin(COMPENSATION_STANDINGS_SQL, 'standing', 'standing."dueId" = due.id')
      .setParameters({ standingBusinessId: scope.businessId });
    return 'parcelId' in asked
      ? listed.andWhere('due.parcelId = :parcelId', asked)
      : listed.andWhere(COMPENSATION_STATE_SQL[asked.state]);
  }

  private standing(scope: TenantScope): SelectQueryBuilder<FinanceDueEntity> {
    return this.refunds(scope)
      .innerJoin(REFUND_STANDINGS_SQL, 'standing', 'standing."dueId" = due.id')
      .setParameters({ standingBusinessId: scope.businessId });
  }

  private async locked<D extends Due>(
    due: SelectQueryBuilder<FinanceDueEntity>,
    read: (row: FinanceDueEntity) => D,
  ): Promise<D | null> {
    const row = await due.setLock('pessimistic_write').getOne();
    return row === null ? null : read(row);
  }
}
