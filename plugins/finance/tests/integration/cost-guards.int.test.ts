import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(982);
const { a, b, sql, store, newId } = kit;
const { add, entryIdOf } = costsKit(kit);
const APPEND_ONLY = ['expense_amount', 'expense_change', 'expense_entry', 'ad_spend', 'exchange_rate'];

let expenseId: string;
let entryId: string;

beforeAll(async () => {
  await store().asOwner(a());
  expenseId = await add({ schedule: 'weekly' });
  entryId = await entryIdOf(expenseId);
  idOf(await kit.changeExpense(expenseId, { category: 'calls' }), 200);
  idOf(await kit.recordAdSpend({ platform: 'meta', currency: 'DZD', amount: 5, spentOn: today() }));
  idOf(await kit.setRate({ currency: 'USD', dzdPer100: 24_550, validFrom: today() }));
});

const entry = (change: Readonly<Record<string, unknown>> = {}): Promise<unknown> => {
  const values = Object.entries({
    ...{ id: newId(), businessId: a().businessId, expenseId, dueOn: dayFromToday(1), amount: 5, createdAt: new Date() },
    ...change,
  });
  return sql(
    `INSERT INTO expense_entry (${values.map(([column]) => `"${column}"`).join(', ')})
       VALUES (${values.map((_value, index) => `$${String(index + 1)}`).join(', ')})`,
    values.map(([, value]) => value),
  );
};

describe('the database', () => {
  it.each(APPEND_ONLY)('keeps %s as it was written', async (table) => {
    expect((await sql(`SELECT id FROM ${table}`)).length).toBeGreaterThan(0);

    await expect(sql(`UPDATE ${table} SET "createdAt" = now()`)).rejects.toThrow(`${table} is append-only`);
    await expect(sql(`DELETE FROM ${table}`)).rejects.toThrow(`${table} is append-only`);
  });

  it('takes one charge of a cost for one day', async () => {
    await expect(entry({ dueOn: today() })).rejects.toThrow('expense_entry_due_once');
  });

  it.each(['salaries', 'commissions'])('takes no cost of the category %s', async (category) => {
    await expect(sql('UPDATE expense SET category = $2 WHERE id = $1', [expenseId, category])).rejects.toThrow(
      'CHK_expense_category',
    );
  });

  it('takes a correction only with a note, on the day and in the business of what it corrects', async () => {
    const correction = { aboutEntryId: entryId, amount: -5, note: 'less', dueOn: today() };

    await expect(entry({ ...correction, note: null })).rejects.toThrow('CHK_expense_entry_correction');
    await expect(entry({ ...correction, dueOn: dayFromToday(1) })).rejects.toThrow('FK_87d85592');
    await expect(entry({ ...correction, businessId: b().businessId })).rejects.toThrow(/violates foreign key/);
    await expect(entry({ amount: -5 })).rejects.toThrow('CHK_expense_entry_amount');
  });
});
