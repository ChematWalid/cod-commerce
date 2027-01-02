import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, type PermissionKey } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { SWEEP_FIELD } from './endpoint-registry';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, rowsOf } from './settings-api-kit';

const suite = orderActionsSuite(997, 'test-custom-fields-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const LABEL = { ar: 'هدية', en: 'Gift' };
const GIFT = { key: 'gift_note', label: LABEL, kind: 'text', required: true, active: true };
const SIZE = { key: 'size', label: LABEL, kind: 'choice', options: ['S', 'M'], required: false, active: true };
const DEFINITIONS = '/orders/custom-field-definitions';
const VIEW: PermissionKey[] = ['orders.view', 'orders.view-all'];

describe('the custom order fields over REST and GraphQL (P4.S3 Task 9)', () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  const definitions = (fields: readonly unknown[]) => kit.http().rest('PUT', DEFINITIONS, { fields });
  const valuesOf = async (codOrderId: string) =>
    fieldsOf(await kit.http().rest('GET', `/orders/${codOrderId}/custom-fields`));

  it('keeps the definitions per business and answers each its own', async () => {
    // Arrange
    await kit.http().asOwner(b());
    await definitions([{ ...SWEEP_FIELD, key: 'only_b' }]);
    await kit.http().asOwner(a());

    // Act
    const saved = await definitions([GIFT, SIZE]);
    const listed = rowsOf(await kit.http().rest('GET', DEFINITIONS));

    // Assert
    expect(saved.status).toBe(200);
    expect(listed.map((field) => field['key'])).toEqual(['gift_note', 'size']);
    expect(listed[1]).toEqual(expect.objectContaining({ kind: 'choice', options: ['S', 'M'], sortOrder: 1 }));
    await kit.http().asOwner(b());
    expect(rowsOf(await kit.http().rest('GET', DEFINITIONS)).map((field) => field['key'])).toEqual(['only_b']);
  });

  it.each<[string, PermissionKey[], number[]]>([
    ['nothing of orders', ['store.settings.edit'], [403, 200, 403, 403]],
    ['orders.view only', VIEW, [200, 403, 200, 403]],
    ['store.settings.edit and orders.view', [...VIEW, 'store.settings.edit'], [200, 200, 200, 403]],
    ['orders.edit and orders.view', [...VIEW, 'orders.edit'], [200, 403, 200, 200]],
  ])('lets a member holding %s through exactly its handlers', async (_name, grants, expected) => {
    // Arrange
    const order = await kit.place(a().stores[0]);
    await kit.http().asMember(a(), grants);

    // Act
    const answers = [
      await kit.http().rest('GET', DEFINITIONS),
      await definitions([SWEEP_FIELD]),
      await kit.http().rest('GET', `/orders/${order.codOrderId}/custom-fields`),
      await kit.http().rest('PATCH', `/orders/${order.codOrderId}/custom-fields`, { values: {} }),
    ];

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual(expected);
  });

  it('refuses a definition write from a member lacking store.settings.edit on one live store', async () => {
    // Arrange
    const [first] = a().stores;
    await kit.http().asMember(a(), [...VIEW, 'store.settings.edit'], [first]);

    // Act
    const answer = await definitions([SWEEP_FIELD]);

    // Assert
    expect(answer.status).toBe(403);
  });

  it('refuses invalid definitions: a choice without options, a bad key, a repeated key', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const bad = [[{ ...GIFT, kind: 'choice' }], [{ ...GIFT, key: 'Bad Key' }], [GIFT, GIFT]];

    // Act
    const answers = await Promise.all(bad.map((fields) => definitions(fields)));

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [400, 'order-ops.invalid-input'],
      [400, 'order-ops.invalid-input'],
      [400, 'order-ops.invalid-input'],
    ]);
  });

  it('stores values against the definitions, names the missing required fields and audits the change', async () => {
    // Arrange
    const order = await kit.place(a().stores[0]);
    await kit.http().asOwner(a());
    await definitions([GIFT, SIZE]);
    const before = await valuesOf(order.codOrderId);

    // Act
    const saved = await kit
      .http()
      .rest('PATCH', `/orders/${order.codOrderId}/custom-fields`, { values: { size: 'M' } });
    const filled = await kit.http().rest('PATCH', `/orders/${order.codOrderId}/custom-fields`, {
      values: { gift_note: 'Happy birthday' },
    });

    // Assert
    expect(before).toEqual({ values: {}, missingFields: ['gift_note'] });
    expect(fieldsOf(saved)).toEqual({ values: { size: 'M' }, missingFields: ['gift_note'] });
    expect(fieldsOf(filled)).toEqual({ values: { size: 'M', gift_note: 'Happy birthday' }, missingFields: [] });
    expect(await valuesOf(order.codOrderId)).toEqual(fieldsOf(filled));
    const [audited] = await kit
      .http()
      .sql<{ n: number }>('SELECT COUNT(*)::int AS n FROM activity_log WHERE "entityId" = $1 AND action = $2', [
        order.codOrderId,
        ACTIVITY_ACTIONS.ORDER_UPDATED,
      ]);
    expect(audited?.n).toBe(2);
  });

  it('refuses an unknown key, a wrong kind and a choice outside the options, storing nothing', async () => {
    // Arrange
    const order = await kit.place(a().stores[0]);
    await kit.http().asOwner(a());
    await definitions([GIFT, SIZE]);

    // Act
    const answers = await Promise.all(
      [{ nope: 'x' }, { gift_note: 4 }, { size: 'XL' }].map((values) =>
        kit.http().rest('PATCH', `/orders/${order.codOrderId}/custom-fields`, { values }),
      ),
    );

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [400, 'order-ops.invalid-input'],
      [400, 'order-ops.invalid-input'],
      [400, 'order-ops.invalid-input'],
    ]);
    expect((await valuesOf(order.codOrderId))['values']).toEqual({});
  });

  it('keeps the value of a field made inactive and no longer requires it', async () => {
    // Arrange
    const order = await kit.place(a().stores[0]);
    await kit.http().asOwner(a());
    await definitions([GIFT]);
    await kit.http().rest('PATCH', `/orders/${order.codOrderId}/custom-fields`, { values: { gift_note: 'Keep me' } });

    // Act
    await definitions([{ ...GIFT, active: false }]);
    const refused = await kit.http().rest('PATCH', `/orders/${order.codOrderId}/custom-fields`, {
      values: { gift_note: 'Changed' },
    });

    // Assert
    expect(refused.status).toBe(400);
    expect(await valuesOf(order.codOrderId)).toEqual({ values: { gift_note: 'Keep me' }, missingFields: [] });
  });

  it("answers 404 for another business's order, reading and writing, and changes nothing there", async () => {
    // Arrange
    const theirs = await kit.place(b().stores[0]);
    await kit.http().asOwner(b());
    await definitions([GIFT]);
    await kit.http().rest('PATCH', `/orders/${theirs.codOrderId}/custom-fields`, { values: { gift_note: 'B only' } });
    await kit.http().asOwner(a());
    await definitions([GIFT]);

    // Act
    const read = await kit.http().rest('GET', `/orders/${theirs.codOrderId}/custom-fields`);
    const write = await kit.http().rest('PATCH', `/orders/${theirs.codOrderId}/custom-fields`, {
      values: { gift_note: 'A took over' },
    });

    // Assert
    expect([read.status, fieldsOf(read)['code']]).toEqual([404, 'order-ops.order-not-found']);
    expect([write.status, fieldsOf(write)['code']]).toEqual([404, 'order-ops.order-not-found']);
    await kit.http().asOwner(b());
    expect((await valuesOf(theirs.codOrderId))['values']).toEqual({ gift_note: 'B only' });
  });

  it('runs the same handlers as GraphQL operations', async () => {
    // Arrange
    const order = await kit.place(a().stores[0]);
    await kit.http().asOwner(a());
    const field = '{ key kind required active sortOrder label { ar en } }';

    // Act
    const saved = await kit.gql(
      `mutation ($fields: [OrderCustomFieldDefinitionInput!]!) { saveOrderCustomFieldDefinitions(fields: $fields) ${field} }`,
      { fields: [{ ...GIFT, key: 'gql_note' }] },
    );
    const listed = await kit.gql(`query { orderCustomFieldDefinitions ${field} }`, {});
    const set = await kit.gql(
      'mutation ($id: String!, $values: JSON!) { setCodOrderCustomFields(id: $id, values: $values) { values missingFields } }',
      { id: order.codOrderId, values: { gql_note: 'Hi' } },
    );
    const read = await kit.gql('query ($id: String!) { codOrderCustomFields(id: $id) { values missingFields } }', {
      id: order.codOrderId,
    });
    const refused = await kit.gql(
      'mutation ($id: String!, $values: JSON!) { setCodOrderCustomFields(id: $id, values: $values) { values } }',
      { id: order.codOrderId, values: { nope: 'x' } },
    );

    // Assert
    expect(saved.code).toBeUndefined();
    expect((listed.data?.['orderCustomFieldDefinitions'] as { key: string }[]).map((row) => row.key)).toContain(
      'gql_note',
    );
    expect(set.data?.['setCodOrderCustomFields']).toEqual({ values: { gql_note: 'Hi' }, missingFields: ['gift_note'] });
    expect(read.data?.['codOrderCustomFields']).toEqual(set.data?.['setCodOrderCustomFields']);
    expect(refused.code).toBe('order-ops.invalid-input');
  });
});
