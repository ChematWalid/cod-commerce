import {
  requestContextOf,
  type SnowflakeIdGeneratorPort,
  type TenantEntity,
  type TenantRepository,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import type { TransactionalConnection } from '@vendure/core';
import { type EntityTarget, type FindOptionsOrder, type FindOptionsWhere, LessThan } from 'typeorm';
import type { ListPage } from '../application/ports/spam-blocks.port';
import type { SpamListEntry, SpamListStore } from '../application/ports/spam-lists.port';

/** How many times an add tries before it gives up on a winner that keeps being deleted. */
const ADD_ROUNDS = 2;

/** A business-wide list row: its id, when it was added, and one text column holding the value. */
type ListRow = TenantEntity & { id: string; createdAt: Date };

/**
 * {@link SpamListStore} over one business-wide table (`spam_allowed_phone`, `spam_trusted_device`) through
 * `TenantRepository` (ADR 0002): `storeId` stays null (D4506). An add is one `INSERT ... ON CONFLICT DO NOTHING` on the
 * `(businessId, value)` unique index (a `RAW_DATA_ACCESS_FILES` entry, the statement bound to the scope's business):
 * a concurrent add of the same value waits for the first, then reads the row that won, inside a transaction too.
 */
export class TypeOrmSpamList<E extends ListRow> implements SpamListStore {
  constructor(
    private readonly rows: TenantRepository<E>,
    private readonly column: keyof E & string,
    private readonly ids: SnowflakeIdGeneratorPort,
    private readonly raw: { readonly connection: TransactionalConnection; readonly entity: EntityTarget<E> },
  ) {}

  async find(scope: TenantScope, value: string): Promise<SpamListEntry | null> {
    const row = await this.rows.findOne(scope, this.byValue(value));
    return row === null ? null : this.entryOf(row);
  }

  async add(scope: TenantScope, value: string): Promise<SpamListEntry> {
    const repository = this.raw.connection.getRepository(requestContextOf(scope), this.raw.entity);
    const sql =
      `INSERT INTO "${repository.metadata.tableName}" ("id", "businessId", "storeId", "${this.column}", "createdAt") ` +
      `VALUES ($1, $2, NULL, $3, $4) ON CONFLICT ("businessId", "${this.column}") DO NOTHING RETURNING "id"`;
    // A second round only when the winner was deleted between the conflict and the read.
    for (let round = 0; round < ADD_ROUNDS; round += 1) {
      const entry = { id: this.ids.next(), value, createdAt: new Date() };
      const params = [entry.id, scope.businessId, value, entry.createdAt];
      if ((await repository.query<{ id: string }[]>(sql, params)).length > 0) return entry;
      const winner = await this.find(scope, value);
      if (winner !== null) return winner;
    }
    throw new Error('A list entry kept vanishing between its conflict and its read');
  }

  async delete(scope: TenantScope, id: string): Promise<boolean> {
    if (!isSnowflake(id)) return false;
    return (await this.rows.delete(scope, this.where({ id }))) === 1;
  }

  async list(scope: TenantScope, page: ListPage): Promise<SpamListEntry[]> {
    if (page.afterId !== undefined && !isSnowflake(page.afterId)) return [];
    const where = this.where(page.afterId === undefined ? {} : { id: LessThan(page.afterId) });
    const rows = await this.rows.find(scope, {
      where,
      order: this.orderById(),
      take: page.limit,
    });
    return rows.map((row) => this.entryOf(row));
  }

  count(scope: TenantScope): Promise<number> {
    return this.rows.count(scope);
  }

  private byValue(value: string): FindOptionsWhere<E> {
    return this.where({ [this.column]: value });
  }

  // Widened to `object`, which TypeORM's mapped types accept: they cannot type a key chosen at run time (`column`).
  private where(fields: object): FindOptionsWhere<E> {
    return fields;
  }

  private orderById(): FindOptionsOrder<E> {
    const newestFirst: object = { id: 'DESC' };
    return newestFirst;
  }

  private entryOf(row: E): SpamListEntry {
    return { id: row.id, value: String(row[this.column]), createdAt: row.createdAt };
  }
}
