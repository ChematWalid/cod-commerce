import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { CustomerSort, CustomerStatusGroup, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, type SelectQueryBuilder } from 'typeorm';
import type { CustomerReadStore, CustomerRows } from '../application/ports/customers-api.port';
import type { CustomerQuery, CustomerRecord } from '../domain/customer-record';
import { CustomerEntity } from './customer.entity';

const SORT_COLUMNS: Readonly<Record<CustomerSort, string>> = {
  orders: 'c.ordersCount',
  spent: 'c.spent',
  last_order: 'c.lastOrderAt',
  name: 'c.name',
};

const GROUP_COLUMNS: Readonly<Record<CustomerStatusGroup, string>> = {
  inProgress: 'c.inProgressCount',
  delivered: 'c.deliveredCount',
  returned: 'c.returnedCount',
  cancelled: 'c.canceledCount',
};

/** A bound and its column; each runs as its own `andWhere` with a named parameter. */
const BOUNDS = [
  ['ordersMin', 'c.ordersCount >= :ordersMin'],
  ['ordersMax', 'c.ordersCount <= :ordersMax'],
  ['returnsMin', 'c.returnedCount >= :returnsMin'],
  ['returnsMax', 'c.returnedCount <= :returnsMax'],
  ['spentMin', 'c.spent >= :spentMin'],
  ['spentMax', 'c.spent <= :spentMax'],
  ['wilaya', 'c.wilayaCode = :wilaya'],
] as const;

/** `%` and `_` are LIKE wildcards; a searched text means them literally. */
const likeOf = (text: string): string => `%${text.replace(/[\\%_]/gu, (character) => `\\${character}`)}%`;

function applyLastOrder(query: SelectQueryBuilder<CustomerEntity>, range: CustomerQuery['lastOrder']): void {
  if (range.from !== undefined) query.andWhere('c.lastOrderAt >= :from', { from: range.from });
  if (range.before !== undefined) query.andWhere('c.lastOrderAt < :before', { before: range.before });
}

function applyFilter(query: SelectQueryBuilder<CustomerEntity>, customers: CustomerQuery): void {
  const { filter, lastOrder, reachStores, phoneDigits, nameText } = customers;
  // shortcut: array overlap without a GIN index, add one if a business passes ~100k customers (D4703).
  if (reachStores !== null) query.andWhere('c.storeIds && CAST(:reach AS bigint[])', { reach: [...reachStores] });
  if (filter.storeId !== undefined) query.andWhere(':storeId = ANY(c.storeIds)', { storeId: filter.storeId });
  if (filter.status !== undefined) query.andWhere(`${GROUP_COLUMNS[filter.status]} > 0`);
  if (filter.banned === true) query.andWhere('c.isBanned = true');
  for (const [key, condition] of BOUNDS) {
    const value = filter[key];
    if (value !== undefined) query.andWhere(condition, { [key]: value });
  }
  applyLastOrder(query, lastOrder);
  if (phoneDigits !== null) query.andWhere('c.phoneE164 LIKE :phone', { phone: likeOf(phoneDigits) });
  if (nameText !== null) query.andWhere('c.name ILIKE :name', { name: likeOf(nameText) });
}

/** {@link CustomerReadStore} on `cod_customer` through `TenantRepository` (ADR 0002): one business per call; the note is its one write. */
@Injectable()
export class TypeOrmCustomerReads implements CustomerReadStore {
  private readonly customers: TenantRepository<CustomerEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.customers = repositories.for(CustomerEntity);
  }

  async page(scope: TenantScope, customers: CustomerQuery, offset: number, limit: number): Promise<CustomerRows> {
    const query = tenantQuery(scope, this.customers, 'c');
    applyFilter(query, customers);
    const direction = customers.order === 'asc' ? 'ASC' : 'DESC';
    // shortcut: offset paging, move to keyset past ~100k customers per business (D4708).
    const [rows, total] = await query
      .orderBy(SORT_COLUMNS[customers.sort], direction, 'NULLS LAST')
      .addOrderBy('c.id', direction)
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    return { rows, total };
  }

  findById(scope: TenantScope, id: string): Promise<CustomerRecord | null> {
    return this.customers.findOne(scope, { id });
  }

  standingsOf(
    scope: TenantScope,
    phones: readonly string[],
  ): Promise<Pick<CustomerRecord, 'id' | 'phoneE164' | 'isBanned' | 'banReason' | 'storeIds'>[]> {
    return this.customers.find(scope, {
      select: { id: true, phoneE164: true, isBanned: true, banReason: true, storeIds: true },
      where: { phoneE164: In([...phones]) },
    });
  }

  async writeNote(scope: TenantScope, id: string, internalNote: string): Promise<boolean> {
    return (await this.customers.update(scope, { id }, { internalNote, updatedAt: new Date() })) > 0;
  }
}
