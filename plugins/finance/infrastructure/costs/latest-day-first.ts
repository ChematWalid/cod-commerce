import { dayOf, dayStartIn } from '@cod/shared';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import type { PagePosition, PageWindow } from '../../domain/page';
import type { BookedDays } from '../../domain/ports/expenses.port';

const DAY_ZONE = 'UTC';

export const dayPositionOf = (day: string): Pick<PagePosition, 'occurredAt'> => ({
  occurredAt: dayStartIn(day, DAY_ZONE),
});

export function withinDays<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  dayColumn: string,
  { from, to }: BookedDays,
): SelectQueryBuilder<T> {
  if (from !== undefined) query.andWhere(`${dayColumn} >= :from`, { from });
  if (to !== undefined) query.andWhere(`${dayColumn} <= :to`, { to });
  return query;
}

export function latestDayFirst<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  dayColumn: string,
  { after, limit }: PageWindow,
): SelectQueryBuilder<T> {
  const idColumn = `${query.alias}.id`;
  const page = query.orderBy(dayColumn, 'DESC').addOrderBy(idColumn, 'DESC').limit(limit);
  if (after === undefined) return page;
  return page.andWhere(`(${dayColumn}, ${idColumn}) < (CAST(:afterDay AS date), CAST(:afterId AS bigint))`, {
    afterDay: dayOf(after.occurredAt, DAY_ZONE),
    afterId: after.id,
  });
}
