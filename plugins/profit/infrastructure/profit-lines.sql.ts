import { costLinesSql, financeLinesSql } from '@cod/plugin-finance';
import { goodsCostSql, stockLostSql } from '@cod/plugin-inventory';
import { soldGoodsSql } from '@cod/plugin-order-intake';
import type { ProfitParameters } from '@cod/shared';

const SOURCES: readonly ((parameters: ProfitParameters) => string)[] = [
  soldGoodsSql,
  goodsCostSql,
  stockLostSql,
  financeLinesSql,
  costLinesSql,
];

export const profitLinesSql = (parameters: ProfitParameters): string =>
  SOURCES.map((linesSql) => `(${linesSql(parameters)})`).join('\nUNION ALL\n');
