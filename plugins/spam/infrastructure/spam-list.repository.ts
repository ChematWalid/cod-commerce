import type { SnowflakeIdGeneratorPort, TenantEntity, TenantRepository } from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { type FindOptionsOrder, type FindOptionsWhere, LessThan } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import type { ListPage } from '../application/ports/spam-blocks.port';
import type { SpamListEntry, SpamListStore } from '../application/ports/spam-lists.port';
import { isUniqueViolation } from './unique-violation';

/** A business-wide list row: its id, when it was added, and one text column holding the value. */
type ListRow = TenantEntity & { id: string; createdAt: Date };

/**
 * {@link SpamListStore} over one business-wide table (`spam_allowed_phone`, `spam_trusted_device`) through
 * `TenantRepository` (ADR 0002): `storeId` stays null (D4506), and the `(businessId, value)` unique index makes a
 * concurrent add of the same value answer the row that won.
 */
export class TypeOrmSpamList<E extends ListRow> implements SpamListStore {
  constructor(
    private readonly rows: TenantRepository<E>,
    private readonly column: keyof E & string,
    private readonly ids: SnowflakeIdGeneratorPort,
  ) {}

  async find(scope: TenantScope, value: string): Promise<SpamListEntry | null> {
    const row = await this.rows.findOne(scope, this.byValue(value));
    return row === null ? null : this.entryOf(row);
  }

  async add(scope: TenantScope, value: string): Promise<SpamListEntry> {
    const entry = { id: this.ids.next(), value, createdAt: new Date() };
    const row = { id: entry.id, storeId: null, [this.column]: value, createdAt: entry.createdAt };
    try {
      await this.rows.insert(scope, this.rowOf(row));
      return entry;
    } catch (error: unknown) {
      const winner = isUniqueViolation(error) ? await this.find(scope, value) : null;
      if (winner === null) throw error;
      return winner;
    }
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

  private rowOf(fields: object): QueryDeepPartialEntity<E> {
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
