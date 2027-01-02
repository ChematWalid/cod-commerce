import { randomUUID } from 'node:crypto';
import { FINANCE_ERROR_CODES as C, type PostedView } from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ChargesRepository } from '../../infrastructure/charges/charges.repository';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(948);
const { payCharges, correctFee, undoPayment, charges, chargesOf, settings, changeSettings } = kit;
const { made, holding, listed, entriesOf, update, makeCarrier, inTransaction, sql } = kit;
const RETURN_DAY = '2026-12-20T10:00:00.000Z';

const refusalOf = ({ status, body }: StoreRestAnswer) => [status, (body as { code?: string }).code];
const idOf = ({ body }: StoreRestAnswer): string => (body as PostedView).id ?? '';

async function owing(amount: number, isDeleted = false) {
  const { businessId } = kit.a();
  const carrier = await makeCarrier(businessId, { isDeleted });
  const fee = await inTransaction(businessId, (tx) =>
    kit
      .app()
      .get(ChargesRepository)
      .append(tx, { carrierAccountId: carrier, kind: 'return-fee', amount, occurredAt: new Date(RETURN_DAY) }),
  );
  return { carrier, fee };
}

beforeAll(async () => {
  await kit.store().asOwner(kit.a());
});

describe('paying the charges of a carrier', () => {
  it('takes the wallet down and the charges to 0, a deleted account included', async () => {
    const { carrier } = await owing(200, true);
    const walletId = await holding(150);

    const paid = await payCharges(carrier, { walletId, amount: 200, note: 'at the counter' });

    expect([paid.status, paid.body]).toEqual([201, { id: idOf(paid), isOverdrawn: true }]);
    expect((await listed(walletId))?.balance).toBe('-50');
    expect((await entriesOf(walletId)).at(-1)).toMatchObject({
      ...{ type: 'carrier-charge-paid', amount: '-200', groupId: idOf(paid) },
    });
    expect(await chargesOf(carrier)).toMatchObject({
      rows: [{ id: idOf(paid), kind: 'paid-in-cash', amount: -200, note: 'at the counter' }, { amount: 200 }],
      open: '0',
    });
  });

  it('is refused above what is open, from an unknown wallet and from one in euros, and changes nothing', async () => {
    const { carrier } = await owing(200);
    const [walletId, euros] = [await made(), await made({ currency: 'EUR' })];

    const refused = [
      await payCharges(carrier, { walletId, amount: 201 }),
      await payCharges(carrier, { walletId: '9007199254740881', amount: 1 }),
      await payCharges(carrier, { walletId: euros, amount: 1 }),
      await payCharges(carrier, { walletId, amount: 0 }),
    ];

    expect(refused.map(refusalOf)).toEqual([
      [409, C.CHARGE_ABOVE_OPEN],
      [404, C.WALLET_NOT_FOUND],
      [422, C.CURRENCY_MISMATCH],
      [422, C.INVALID_INPUT],
    ]);
    expect((await chargesOf(carrier)).open).toBe('200');
  });

  it('happens once for one idempotency key, which another carrier may not use', async () => {
    const [{ carrier }, other] = [await owing(200), await owing(200)];
    const body = { walletId: await made(), amount: 50, idempotencyKey: randomUUID() };

    const [first, again] = [await payCharges(carrier, body), await payCharges(carrier, body)];

    expect(again.body).toEqual(first.body);
    expect(refusalOf(await payCharges(other.carrier, body))).toEqual([422, C.IDEMPOTENCY_KEY_REUSED]);
    expect((await chargesOf(carrier)).open).toBe('150');
  });
});

describe('undoing a payment of charges', () => {
  it('brings both sides back once, and only a payment', async () => {
    const { carrier, fee } = await owing(200);
    const walletId = await made();
    const paid = idOf(await payCharges(carrier, { walletId, amount: 200 }));

    const undone = await undoPayment(carrier, paid, { note: 'not paid' });

    expect([undone.status, undone.body]).toEqual([201, { id: idOf(undone) }]);
    expect((await listed(walletId))?.balance).toBe('0');
    expect(await chargesOf(carrier)).toMatchObject({
      rows: [{ kind: 'undo', aboutEntryId: paid }, {}, {}],
      open: '200',
    });
    expect(refusalOf(await undoPayment(carrier, paid, { note: 'again' }))).toEqual([409, C.CHARGE_ALREADY_UNDONE]);
    for (const entryId of [fee, idOf(undone)]) {
      expect(refusalOf(await undoPayment(carrier, entryId, { note: 'no' }))).toEqual([422, C.CHARGE_NOT_A_PAYMENT]);
    }
  });

  it('is refused into a wallet archived since, and works once it is back', async () => {
    const { carrier } = await owing(200);
    const walletId = await holding(200);
    const paid = idOf(await payCharges(carrier, { walletId, amount: 200 }));
    expect((await update(walletId, { archived: true })).status).toBe(200);

    expect(refusalOf(await undoPayment(carrier, paid, { note: 'not paid' }))).toEqual([409, C.WALLET_ARCHIVED]);
    expect((await chargesOf(carrier)).open).toBe('0');
    await update(walletId, { archived: false });
    expect((await undoPayment(carrier, paid, { note: 'not paid' })).status).toBe(201);
  });
});

describe('correcting a billed return fee', () => {
  it('is dated the day of the return, ends at the last amount, and says who owes whom', async () => {
    const { carrier, fee } = await owing(200);
    await payCharges(carrier, { walletId: await made(), amount: 200 });

    for (const amount of [250, 150]) {
      expect((await correctFee(carrier, fee, { amount, note: 'their bill' })).status).toBe(200);
    }
    const same = await correctFee(carrier, fee, { amount: 150, note: 'their bill' });

    expect([same.status, same.body]).toEqual([200, { id: null }]);
    const { rows, open } = await chargesOf(carrier);
    expect(open).toBe('-50');
    expect(rows.filter(({ kind }) => kind === 'fee-correction')).toMatchObject([
      { amount: -100, occurredAt: RETURN_DAY, aboutEntryId: fee },
      { amount: 50, occurredAt: RETURN_DAY, aboutEntryId: fee },
    ]);
  });

  it('needs a note, and a fee of that carrier', async () => {
    const [{ carrier, fee }, other] = [await owing(200), await owing(200)];
    const paid = idOf(await payCharges(carrier, { walletId: await made(), amount: 1 }));

    const refused = [
      await correctFee(carrier, fee, { amount: 150 }),
      await correctFee(carrier, paid, { amount: 150, note: 'their bill' }),
      await correctFee(carrier, other.fee, { amount: 150, note: 'their bill' }),
      await correctFee(carrier, 'x', { amount: 150, note: 'their bill' }),
    ];

    expect(refused.map(refusalOf)).toEqual([
      [422, C.INVALID_INPUT],
      [422, C.CHARGE_NOT_A_FEE],
      [404, C.CHARGE_NOT_FOUND],
      [404, C.CHARGE_NOT_FOUND],
    ]);
  });
});

describe('the list of charges', () => {
  it('pages with its cursor, the open sum staying that of the whole', async () => {
    const { carrier, fee } = await owing(200);
    const paid = idOf(await payCharges(carrier, { walletId: await made(), amount: 50 }));

    const first = (await charges(carrier, { limit: '1' })).body as { nextCursor: string };
    const last = (await charges(carrier, { limit: '1', cursor: first.nextCursor })).body;

    expect([first, last]).toMatchObject([
      { rows: [{ id: paid }], open: '150' },
      { rows: [{ id: fee }], open: '150', nextCursor: null },
    ]);
  });

  it('is empty with 0 open for a carrier that charged nothing, and refuses a query it does not know', async () => {
    const carrier = await makeCarrier(kit.a().businessId);

    expect((await charges(carrier)).body).toEqual({ rows: [], nextCursor: null, open: '0', members: {} });
    expect(refusalOf(await charges(carrier, { from: '2026-12-01' }))).toEqual([422, C.INVALID_INPUT]);
  });
});

describe('the default return fee', () => {
  it('is 200 until it is changed, by one business for itself', async () => {
    expect((await settings()).body).toEqual({ returnFee: 200 });

    expect([(await changeSettings({ returnFee: 180 })).body, (await settings()).body]).toEqual([
      { returnFee: 180 },
      { returnFee: 180 },
    ]);
    expect(refusalOf(await changeSettings({ returnFee: -1 }))).toEqual([422, C.INVALID_INPUT]);
    await kit.store().asOwner(kit.b());
    expect((await settings()).body).toEqual({ returnFee: 200 });
    await kit.store().asOwner(kit.a());
  });
});

describe('the activity log of the charges', () => {
  it('names who did what to which entry, without an amount or a note', async () => {
    const { carrier, fee } = await owing(77_777);
    const paid = idOf(await payCharges(carrier, { walletId: await made(), amount: 77_777, note: 'Hidden note' }));
    const corrected = idOf(await correctFee(carrier, fee, { amount: 66_666, note: 'Hidden note' }));
    const undone = idOf(await undoPayment(carrier, paid, { note: 'Hidden note' }));
    await changeSettings({ returnFee: 55_555 });

    const rows = await sql<Record<string, unknown>>(
      `SELECT action, "entityType", "entityId", summary, diff, "storeId", "actorAdministratorId" IS NOT NULL AS "hasActor"
         FROM activity_log WHERE "businessId" = $1 AND "entityType" IN ('carrier-charge', 'finance-settings')
         ORDER BY id DESC LIMIT 4`,
      [kit.a().businessId],
    );

    expect(rows.reverse().map((row) => [row['action'], row['entityType'], row['entityId']])).toEqual([
      ['finance.carrier-charge.paid', 'carrier-charge', paid],
      ['finance.carrier-charge.corrected', 'carrier-charge', corrected],
      ['finance.carrier-charge.payment-undone', 'carrier-charge', undone],
      ['finance.return-fee.changed', 'finance-settings', expect.any(String)],
    ]);
    for (const row of rows) expect(row).toMatchObject({ diff: {}, storeId: null, hasActor: true });
    expect(JSON.stringify(rows.map(({ summary, diff }) => [summary, diff]))).not.toMatch(/77777|66666|55555|Hidden/);
  });
});
