import { CARRIER_ACCOUNT_ERROR_CODES as C, CARRIER_ROUTES as R } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';

const { server, adminClient } = carriersTestEnvironment(974);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

/** A private courier connection delivered by `member`, with no name of its own. */
const courierBody = (member?: string) => ({
  system: 'private-courier',
  autoValidate: false,
  writeOpeningNote: false,
  openingAllowed: true,
  fields: member === undefined ? {} : { member },
});

describe('connecting a private courier', { timeout: TEST_TIMEOUT_MS }, () => {
  it('stores the member as the assignee, names them in the list and shows no webhook key', async () => {
    // Arrange
    const { a } = fixtures;
    const courier = String((await kit.member(a, ['orders.view'])).administratorId);
    await kit.sql(`UPDATE team_member SET "firstName" = 'Nadia', "lastName" = 'Saidi' WHERE "administratorId" = $1`, [
      courier,
    ]);
    await kit.asOwner(a);

    // Act
    const connected = await kit.connect(courierBody(courier));
    const listed = await kit.rest('GET', R.accounts);

    // Assert
    expect(listed.body).toEqual([connected]);
    expect(connected).toMatchObject({
      system: 'private-courier',
      status: 'active',
      assignee: { id: courier, name: 'Nadia Saidi' },
      config: { member: courier },
      credentials: {},
      webhookKey: null,
    });
    expect(['موصّل خاص', 'Private Courier']).toContain(connected.name);
    expect(await kit.sql('SELECT "assigneeId", config FROM carrier_account WHERE id = $1', [connected.id])).toEqual([
      { assigneeId: courier, config: {} },
    ]);
  });

  it('needs a member: none is 400', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);

    // Act
    const answer = await kit.rest('POST', R.accounts, courierBody());

    // Assert
    expect(answer).toMatchObject({ status: 400, body: { fields: [{ field: 'member', problem: 'required' }] } });
  });

  it("refuses another business's member, a removed one, a deactivated one and an unknown one, on connect and edit", async () => {
    // Arrange
    const { a, b } = fixtures;
    const memberOf = async (business: typeof a) =>
      String((await kit.member(business, ['orders.view'])).administratorId);
    const [active, removed, inactive, foreign] = [
      await memberOf(a),
      await memberOf(a),
      await memberOf(a),
      await memberOf(b),
    ];
    await kit.sql('UPDATE team_member SET "removedAt" = now() WHERE "administratorId" = $1', [removed]);
    await kit.sql(`UPDATE team_member SET status = 'inactive' WHERE "administratorId" = $1`, [inactive]);
    await kit.asOwner(a);
    const { id } = await kit.connect(courierBody(active));

    // Act
    const answers = [];
    for (const member of [foreign, removed, inactive, '999999']) {
      answers.push(await kit.rest('POST', R.accounts, courierBody(member)));
      answers.push(await kit.rest('PATCH', pathOf(R.account, id), { fields: { member } }));
    }

    // Assert
    for (const answer of answers) {
      expect(answer).toMatchObject({ status: 422, body: { code: C.ASSIGNEE_NOT_ELIGIBLE } });
    }
    expect((await kit.rest('GET', pathOf(R.account, id))).body).toMatchObject({ assignee: { id: active } });
  });
});
