import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { DueExpense, DueExpensePages } from '../../domain/ports/due-expense-run.port';

const EXPENSES_PER_PAGE = 200;
const DUE_SQL = `SELECT id::text AS id, "businessId"::text AS "businessId", schedule
  FROM expense WHERE "nextDueOn" <= $1::date AND expense.id > $2::bigint ORDER BY expense.id LIMIT $3`;

@Injectable()
export class DueExpenseScan implements DueExpensePages {
  constructor(private readonly connection: TransactionalConnection) {}

  after(id: string, today: string): Promise<readonly DueExpense[]> {
    return this.connection.rawConnection.query<DueExpense[]>(DUE_SQL, [today, id, EXPENSES_PER_PAGE]);
  }
}
