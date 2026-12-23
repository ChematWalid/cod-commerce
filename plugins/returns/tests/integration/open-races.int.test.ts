import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1000);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching) };

const outcomeOf = ({ status, body }: { status: number; body: Record<string, unknown> }) => [status, body['code']];
const nothing = () => Promise.resolve();

/** Each race is held on the order's row until every side waits for it, so none depends on luck. */
describe('returns of one order at once (D5301)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('opens one return when two members ask for the same units', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(2);
    const both = [{ itemId: await kit.lineOf(codOrderId), quantity: 2 }];

    // Act
    const answers = await kit.whileHeld(
      codOrderId,
      () => [kit.open(codOrderId, both), kit.open(codOrderId, both)],
      nothing,
    );

    // Assert
    expect(answers.map(outcomeOf).sort()).toEqual([
      [201, undefined],
      [409, C.IN_PROGRESS],
    ]);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
  });

  it.each([
    [1, [201, undefined], 0],
    [2, [422, C.UNITS_EXCEEDED], 1],
  ])('counts the units of a return processed while %i more were asked for', async (quantity, outcome, left) => {
    // Arrange
    const { codOrderId } = await kit.delivered(3);
    const itemId = await kit.lineOf(codOrderId);
    const first = await kit.opened(codOrderId, { itemId, quantity: 2 });

    // Act
    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [kit.open(codOrderId, [{ itemId, quantity }])],
      (sql) => sql(...kit.processedSql(first)),
    );

    // Assert
    expect(answer === undefined ? undefined : outcomeOf(answer)).toEqual(outcome);
    expect(await kit.leftOf(codOrderId)).toMatchObject({ left: [left] });
  });

  it('holds the units once when an exchange is planned while staff open a return of them', async () => {
    // Arrange
    const original = await kit.delivered(2);
    const { codOrderId } = original;
    const exchange = await kit.confirmed();
    const both = [{ itemId: await kit.lineOf(codOrderId), quantity: 2 }];
    const plan = () =>
      kit.planned(original, exchange, both).then(
        () => 'planned',
        (error: unknown) => (error as { code: unknown }).code,
      );
    const open = async () => outcomeOf(await kit.open(codOrderId, both));

    // Act
    const [planned, opened] = await kit.whileHeld<unknown>(codOrderId, () => [plan(), open()], nothing);

    // Assert
    const kinds = (await kit.returnsOf(codOrderId)).map(({ kind }) => kind);
    expect([
      { planned: 'planned', opened: [409, C.IN_PROGRESS], kinds: ['exchange'] },
      { planned: C.IN_PROGRESS, opened: [201, undefined], kinds: ['after-delivery'] },
    ]).toContainEqual({ planned, opened, kinds });
  });

  it('never cancels a return that was processed meanwhile', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(1);
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });

    // Act
    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [kit.cancel(returnId)],
      (sql) => sql(...kit.processedSql(returnId)),
    );

    // Assert
    expect(answer === undefined ? undefined : outcomeOf(answer)).toEqual([409, C.NOT_CANCELLABLE]);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([{ state: 'processed' }]);
  });

  it('cancels once when two members cancel, and frees the units once', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(2);
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });

    // Act
    const answers = await kit.whileHeld(codOrderId, () => [kit.cancel(returnId), kit.cancel(returnId)], nothing);

    // Assert
    expect(answers.map(outcomeOf).sort()).toEqual([
      [200, undefined],
      [409, C.NOT_CANCELLABLE],
    ]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [2] });
    expect(await kit.historyOf(codOrderId)).toHaveLength(2);
  });
});
