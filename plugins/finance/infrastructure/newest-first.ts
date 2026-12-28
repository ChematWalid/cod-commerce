import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import type { PageWindow } from '../domain/page';

export function newestFirst<T extends ObjectLiteral>(
  entries: SelectQueryBuilder<T>,
  { after, limit }: PageWindow,
): SelectQueryBuilder<T> {
  const page = entries.orderBy('entry.occurredAt', 'DESC').addOrderBy('entry.id', 'DESC').limit(limit);
  if (after === undefined) return page;
  return page.andWhere('(entry.occurredAt, entry.id) < (CAST(:afterAt AS timestamptz), CAST(:afterId AS bigint))', {
    afterAt: after.occurredAt,
    afterId: after.id,
  });
}
