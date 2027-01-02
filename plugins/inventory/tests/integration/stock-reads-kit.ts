import {
  INVENTORY_ROUTES as R,
  type MissingCostsPage,
  type MissingUnitsPage,
  type StockHistoryPage,
  type StockListPage,
  type StockSummaryView,
  type StockVariantView,
} from '@cod/shared';
import { expect } from 'vitest';
import type { RestAnswer } from '../../../carriers/tests/integration/carriers-kit';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';

type Query = Readonly<Record<string, string>>;

export function stockReadsKit(kit: ReturnType<typeof dispatchKit>) {
  const ask = (route: string, query: Query = {}): Promise<RestAnswer> =>
    kit.api().rest('GET', `${route}?${new URLSearchParams(query).toString()}`);
  const answered = async <T>(route: string, query?: Query): Promise<T> => {
    const answer = await ask(route, query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as unknown as T;
  };

  const list = (query?: Query) => answered<StockListPage>(R.list, query);
  const summary = (query?: Query) => answered<StockSummaryView>(R.summary, query);
  const history = (query?: Query) => answered<StockHistoryPage>(R.history, query);
  const missing = (query?: Query) => answered<MissingUnitsPage>(R.missing, query);
  const missingCosts = (query?: Query) => answered<MissingCostsPage>(R.missingOrderCosts, query);
  const listed = async (query?: Query): Promise<StockVariantView[]> =>
    (await list(query)).items.flatMap(({ variants }) => variants);
  const namesOf = async (query?: Query): Promise<string[]> =>
    (await list(query)).items.map(({ title }) => title).sort();

  return { ask, list, summary, history, missing, missingCosts, listed, namesOf };
}
