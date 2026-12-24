import { type PermissionKey, RETURN_ERROR_CODES as C, type ReturnRow } from '@cod/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { listKit } from './list-kit';
import { codeOf } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1009);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching), ...listKit(suite, dispatching) };

const SEE: PermissionKey = 'orders.returns.view';

describe('scanning and reading returns (P5.S3, D5314)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  // The search's word operator: a migration creates it, `synchronize` does not.
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });
  beforeEach(async () => {
    await kit.api().asOwner(a());
    await kit.forgetReturns();
  });

  it('finds an open return by tracking or order number, however the code was typed', async () => {
    // Arrange
    const { codOrderId, returnId } = await kit.anOpenReturn();
    await kit.tracked(codOrderId, 'YAL-SC01');

    // Act
    const codes = ['YAL-SC01', '  yal-sc01 \n', await kit.orderNumberOf(codOrderId)];
    const found = [];
    for (const code of codes) found.push(await kit.scanned(code));

    // Assert
    expect(found).toEqual(codes.map(() => [returnId]));
  });

  it("finds the original's return by the exchange parcel's number", async () => {
    // Arrange
    const original = await kit.delivered();
    const exchange = await kit.exchanged(original, [{ itemId: await kit.lineOf(original.codOrderId), quantity: 1 }]);
    await kit.tracked(exchange.codOrderId, 'EX-SC02');
    await kit.api().sql(`UPDATE return_record SET state = 'open', "openedAt" = now()`);
    await kit.api().asOwner(a());

    // Act
    const found = await kit.scanned('ex-sc02');

    // Assert
    expect(found).toEqual((await kit.returnsOf(original.codOrderId)).map(({ id }) => id));
  });

  it('finds an order number however it is typed, a private courier tracking number included', async () => {
    // Arrange: a private courier's tracking number is its order number.
    const { codOrderId, returnId } = await kit.anOpenReturn();
    await kit.tracked(codOrderId, await kit.orderNumberOf(codOrderId));
    const typed = await kit.typedNumbersOf(codOrderId);

    // Act
    const found = [];
    for (const code of typed) found.push([await kit.scanned(code), await kit.idsOf({ q: code })]);

    // Assert
    expect(found).toEqual(typed.map(() => [[returnId], [returnId]]));
  });

  it("finds the original's return by the exchange order's number", async () => {
    // Arrange
    const original = await kit.delivered();
    const exchange = await kit.exchanged(original, [{ itemId: await kit.lineOf(original.codOrderId), quantity: 1 }]);
    await kit.api().sql(`UPDATE return_record SET state = 'open', "openedAt" = now()`);
    await kit.api().asOwner(a());
    const typed = await kit.typedNumbersOf(exchange.codOrderId);

    // Act
    const found = [];
    for (const code of typed) found.push([await kit.scanned(code), await kit.idsOf({ q: code })]);

    // Assert
    const ids = (await kit.returnsOf(original.codOrderId)).map(({ id }) => id);
    expect(found).toEqual(typed.map(() => [ids, ids]));
  });

  it('says why nothing is open: processed, nothing waiting, or unknown', async () => {
    // Arrange
    const done = await kit.anOpenReturn();
    await kit.tracked(done.codOrderId, 'YAL-DONE');
    await kit.process(done.returnId);
    const kept = await kit.delivered();
    await kit.tracked(kept.codOrderId, 'YAL-KEPT');

    // Act
    const answers = [await kit.scan('YAL-DONE'), await kit.scan('YAL-KEPT'), await kit.scan('YAL-NONE')];

    // Assert
    expect(answers.map(codeOf)).toEqual([
      [409, C.ALREADY_PROCESSED],
      [409, C.NOTHING_WAITING],
      [404, C.NOT_FOUND],
    ]);
  });

  it("shows business B nothing of business A's", async () => {
    // Arrange
    const { codOrderId, returnId } = await kit.anOpenReturn();
    await kit.tracked(codOrderId, 'YAL-A-ONLY');
    await kit.api().asOwner(suite.fixtures.b);

    // Act
    const read = [await kit.idsOf(), await kit.counts(), await kit.idsOf({ q: 'YAL-A-ONLY' })];
    const refused = [
      await kit.one(returnId),
      await kit.scan('YAL-A-ONLY'),
      await kit.scan(await kit.orderNumberOf(codOrderId)),
      await kit.get('/orders/returns', { storeIds: a().stores[0].id }),
    ];

    // Assert
    expect(read).toEqual([[], [0, 0, 0], []]);
    expect(refused.map(codeOf)).toEqual(Array(4).fill([404, C.NOT_FOUND]));
  });

  it('gives a member their stores only, rows, counts and scan alike', async () => {
    // Arrange
    const held = await kit.anOpenReturn(1, a().stores[1]);
    const other = await kit.anOpenReturn();
    await kit.tracked(other.codOrderId, 'YAL-OTHER');
    await kit.tracked(held.codOrderId, 'YAL-HELD');
    await kit.api().asMember(a(), [SEE, 'orders.view-all'], [a().stores[1]]);

    // Act
    const read = [await kit.idsOf(), await kit.counts(), await kit.scanned('YAL-HELD')];
    const refused = [await kit.one(other.returnId), await kit.scan('YAL-OTHER')];

    // Assert
    expect(read).toEqual([[held.returnId], [1, 0, 1], [held.returnId]]);
    expect(refused.map(codeOf)).toEqual(Array(2).fill([404, C.NOT_FOUND]));
  });

  it('gives a member without orders.view-all their own orders only', async () => {
    // Arrange
    const own = await kit.anOpenReturn();
    const other = await kit.anOpenReturn();
    await kit.tracked(other.codOrderId, 'YAL-THEIRS');
    const member = await kit.api().member(a(), [SEE]);
    await kit.set(own.codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
    await kit.api().team.signIn(member, a().stores[0]);

    // Act
    const read = [await kit.idsOf(), await kit.counts()];
    const refused = [await kit.one(other.returnId), await kit.scan('YAL-THEIRS')];

    // Assert
    expect(read).toEqual([[own.returnId], [1, 0, 1]]);
    expect(refused.map(codeOf)).toEqual(Array(2).fill([404, C.NOT_FOUND]));
  });

  it('searches phones and names among their own orders only', async () => {
    // Arrange
    const own = await kit.anOpenReturn();
    const other = await kit.anOpenReturn();
    for (const { codOrderId } of [own, other]) {
      await kit.set(codOrderId, `"phoneE164" = '+213555120077', "searchText" = 'zoubida belkacem'`);
    }
    const member = await kit.api().member(a(), [SEE]);
    await kit.set(own.codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
    await kit.api().team.signIn(member, a().stores[0]);

    // Act
    const found = [await kit.idsOf({ q: '0555 12 00 77' }), await kit.idsOf({ q: 'zoubida' })];

    // Assert
    expect(found).toEqual([[own.returnId], [own.returnId]]);
  });

  it('refuses a member without orders.returns.view', async () => {
    // Arrange
    const { returnId } = await kit.anOpenReturn();
    await kit.api().asMember(a(), ['orders.view', 'orders.view-all', 'orders.returns.process']);

    // Act
    const answers = [await kit.get('/orders/returns'), await kit.one(returnId), await kit.scan('x')];
    const counts = await kit.get('/orders/returns/counts');

    // Assert
    expect([...answers, counts].map(({ status }) => status)).toEqual([403, 403, 403, 403]);
  });

  it('says an undelivered return can be cancelled only while the buyer has the goods (R18)', async () => {
    // Arrange
    const { codOrderId, returnId } = await kit.anOpenReturn();
    await kit.api().sql(`UPDATE return_record SET kind = 'undelivered' WHERE id = $1`, [returnId]);
    await kit.api().asOwner(a());
    const cancellableWhen = async (assignment: string) => {
      await kit.set(codOrderId, assignment);
      return ((await kit.one(returnId)).body as unknown as ReturnRow).cancellable;
    };

    // Act
    const answers = [
      await cancellableWhen(`status = 'Delivered', "deliveredAt" = now(), "returnedAt" = NULL`),
      await cancellableWhen(`"returnedAt" = now()`),
      await cancellableWhen(`status = 'Returned', "deliveredAt" = NULL, "returnedAt" = NULL`),
    ];

    // Assert
    expect(answers).toEqual([true, false, false]);
  });
});
