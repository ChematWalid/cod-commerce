import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { DELIVERY_PRICING_ERROR_CODES, toBusinessId, toSnowflake } from '@cod/shared';
import { failureOf, type StoreRestAnswer } from '@cod/testing';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import gql from 'graphql-tag';
import { describe, expect, it, vi } from 'vitest';
import { CarrierSyncService } from '../../application/carrier-sync.service';
import type { FeeGroupPorts } from '../../application/fee-group-ports';
import { FEE_GROUP_PORTS } from '../../application/tokens';
import { asOperationContext } from '../../domain/ports/operation-context';
import { FixedCarrierRates } from '../fakes/in-memory-fee-groups';
import {
  communeRow,
  deliveryPricingSuite,
  groupInput,
  type GroupResult,
  priceAdjustment,
  pricingCsv,
  UPDATE_GROUP,
} from './delivery-pricing-kit';

const suite = deliveryPricingSuite({ plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const D = DELIVERY_PRICING_ERROR_CODES;
const ACCOUNT = toSnowflake('77');
const LOCK_WAIT_TIMEOUT_MS = 20_000;
const SET_COMMUNES_AT = `mutation ($groupId: String!, $rows: [DeliveryFeeCommuneRateInput!]!, $expectedUpdatedAt: String) {
  setDeliveryFeeCommuneRates(groupId: $groupId, provinceCode: "16", rows: $rows, expectedUpdatedAt: $expectedUpdatedAt) {
    id updatedAt
  }
}`;

const pathOf = (id: string): string => `/delivery-fees/${id}`;
const codesOf = async (document: string, variables: Record<string, unknown>): Promise<readonly string[]> =>
  (await failureOf(suite.kit.client.query(gql(document), variables))).codes;

/** An option of A's first store that names the carrier account (by SQL: no carriers plugin runs here). */
async function openedGroup(name: string): Promise<GroupResult> {
  await suite.kit.asOwner(suite.fixtures.a);
  const group = await suite.kit.createGroup(name);
  await suite.kit.query('UPDATE delivery_fee_group SET "carrierId" = NULL WHERE "carrierId" = $1', [ACCOUNT]);
  await suite.kit.query('UPDATE delivery_fee_group SET "carrierId" = $1 WHERE id = $2', [ACCOUNT, group.id]);
  return group;
}

/** The worker's price sync of A's account, with Alger (or its commune `codeOns`) at `home`. */
async function syncAlger(home: number, codeOns: number | null = null): Promise<unknown> {
  const { a } = suite.fixtures;
  const ctx = await suite.kit.app
    .get(RequestContextService)
    .create({ apiType: 'admin', channelOrToken: a.stores[0].channelToken });
  const rates = new FixedCarrierRates([{ provinceCode: '16', codeOns, home, desk: 400 }]);
  const sync = new CarrierSyncService(suite.kit.app.get<FeeGroupPorts>(FEE_GROUP_PORTS), rates);
  return sync.syncAccount(asOperationContext(ctx), { businessId: toBusinessId(a.businessId) }, ACCOUNT);
}

/** A REST write that must succeed. */
async function accepted(call: Promise<StoreRestAnswer>): Promise<void> {
  expect((await call).status).toBe(200);
}

/** Every way the option's prices change behind an open editor. */
const WRITERS: readonly (readonly [string, (id: string) => Promise<unknown>])[] = [
  ['a carrier sync of a wilaya', () => syncAlger(900)],
  ['a carrier sync of a commune only', () => syncAlger(900, 1601)],
  ['a bulk raise', (id) => accepted(suite.kit.rest('POST', `${pathOf(id)}/adjust`, priceAdjustment()))],
  [
    'a CSV import',
    (id) =>
      accepted(suite.kit.restCsv(`${pathOf(id)}/import?dryRun=false`, pricingCsv('wilaya,16,,650,400,true,true'))),
  ],
  [
    'one price for every commune',
    (id) => accepted(suite.kit.rest('PUT', `${pathOf(id)}/communes/16/prices`, { homePrice: 450 })),
  ],
  [
    'a commune save',
    (id) => accepted(suite.kit.rest('PUT', `${pathOf(id)}/communes/16`, { rows: [communeRow(1601, 450)] })),
  ],
  [
    'another save',
    (id) => accepted(suite.kit.rest('PUT', pathOf(id), { ...groupInput('Other tab', 620), carrierId: ACCOUNT })),
  ],
];

describe('saving prices read before another write (issue 360)', () => {
  it.each(WRITERS)('refuses both saves after %s, over GraphQL and REST, and writes nothing', async (label, write) => {
    // Arrange
    const { id, updatedAt: expectedUpdatedAt } = await openedGroup(label);
    await write(id);
    const written = await suite.kit.group(id);
    const input = { ...groupInput('Stale'), expectedUpdatedAt };
    const rows = [communeRow(1601, 1)];

    // Act
    const codes = [
      ...(await codesOf(UPDATE_GROUP, { id, input })),
      ...(await codesOf(SET_COMMUNES_AT, { groupId: id, rows, expectedUpdatedAt })),
    ];
    const rest = [
      await suite.kit.rest('PUT', pathOf(id), input),
      await suite.kit.rest('PUT', `${pathOf(id)}/communes/16`, { rows, expectedUpdatedAt }),
    ];

    // Assert
    expect(codes).toEqual([D.STALE, D.STALE]);
    for (const answer of rest) expect(answer).toMatchObject({ status: 409, body: { code: D.STALE } });
    expect(await suite.kit.group(id)).toEqual(written);
  });

  it('accepts the version each answer gives, and a client that sends none', async () => {
    // Arrange
    const group = await openedGroup('Current');
    const current = { ...groupInput('Current', 610), carrierId: ACCOUNT, expectedUpdatedAt: group.updatedAt };

    // Act
    const saved = await suite.kit.rest('PUT', pathOf(group.id), current);
    const { updatedAt } = saved.body as GroupResult;
    const communes = await suite.kit.rest('PUT', `${pathOf(group.id)}/communes/16`, {
      rows: [communeRow(1601, 450)],
      expectedUpdatedAt: updatedAt,
    });
    const unchecked = await suite.kit.rest('PUT', pathOf(group.id), { ...groupInput('Unchecked'), carrierId: null });

    // Assert
    expect([saved.status, communes.status, unchecked.status]).toEqual([200, 200, 200]);
  });

  it('leaves the version alone when a carrier sync moves no price', async () => {
    // Arrange
    const { id } = await openedGroup('Same prices');
    await syncAlger(900);
    const synced = await suite.kit.group(id);

    // Act
    const result = await syncAlger(900);

    // Assert
    expect(result).toBe('synced');
    expect(await suite.kit.group(id)).toEqual(synced);
  });

  it('refuses a malformed version as invalid input', async () => {
    // Arrange
    const { id } = await openedGroup('Malformed');

    // Act
    const answer = await suite.kit.rest('PUT', pathOf(id), { ...groupInput(), expectedUpdatedAt: 'yesterday' });

    // Assert
    expect(answer).toMatchObject({ status: 400, body: { code: D.INVALID_INPUT } });
  });

  it('compares under the row lock: a save waiting for another write is refused once it commits', async () => {
    // Arrange: another writer holds the row and has moved the version, not committed yet
    const { id, updatedAt: expectedUpdatedAt } = await openedGroup('Race');
    const writer = suite.kit.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await writer.startTransaction();
    try {
      await writer.query(
        `UPDATE delivery_fee_group SET "updatedAt" = "updatedAt" + interval '1 second' WHERE id = $1`,
        [id],
      );

      // Act
      const save = suite.kit.rest('PUT', pathOf(id), { ...groupInput('Race lost'), expectedUpdatedAt });
      await vi.waitFor(
        async () => {
          const waiting = await suite.kit.query(
            `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(waiting.length).toBeGreaterThan(0);
        },
        { timeout: LOCK_WAIT_TIMEOUT_MS, interval: 50 },
      );
      await writer.commitTransaction();

      // Assert
      expect(await save).toMatchObject({ status: 409, body: { code: D.STALE } });
      expect((await suite.kit.group(id))?.name).toBe('Race');
    } finally {
      if (writer.isTransactionActive) await writer.rollbackTransaction();
      await writer.release();
    }
  });
});

describe('applying an import previewed before another write', () => {
  const IMPORT = `mutation ($groupId: String!, $file: Upload!, $dryRun: Boolean, $expectedUpdatedAt: String) {
    importDeliveryFeeGroupCsv(groupId: $groupId, file: $file, dryRun: $dryRun, expectedUpdatedAt: $expectedUpdatedAt) {
      applied updatedAt
    }
  }`;
  const file = pricingCsv('wilaya,31,,640,400,true,true');
  interface ImportAnswer {
    readonly data: { readonly importDeliveryFeeGroupCsv: { readonly updatedAt: string } } | null;
    readonly errors?: readonly { readonly extensions?: { readonly code?: string } }[];
  }
  const imported = async (variables: object): Promise<ImportAnswer> =>
    (await suite.kit.upload(IMPORT, { ...variables }, file)).body as ImportAnswer;

  it('is refused over GraphQL and REST and writes nothing; the version of a new preview is accepted', async () => {
    // Arrange
    const { id: groupId } = await openedGroup('Previewed');
    const preview = await imported({ groupId });
    const expectedUpdatedAt = preview.data?.importDeliveryFeeGroupCsv.updatedAt;
    await accepted(suite.kit.rest('POST', `${pathOf(groupId)}/adjust`, priceAdjustment()));
    const written = await suite.kit.group(groupId);
    const applyPath = (version: string) => `${pathOf(groupId)}/import?dryRun=false&expectedUpdatedAt=${version}`;

    // Act
    const graphql = await imported({ groupId, dryRun: false, expectedUpdatedAt });
    const rest = await suite.kit.restCsv(applyPath(String(expectedUpdatedAt)), file);
    const unwritten = await suite.kit.group(groupId);
    const current = await suite.kit.restCsv(applyPath(String(written?.updatedAt)), file);

    // Assert
    expect(graphql.errors?.map((error) => error.extensions?.code)).toEqual([D.STALE]);
    expect(rest).toMatchObject({ status: 409, body: { code: D.STALE } });
    expect(unwritten).toEqual(written);
    expect(current).toMatchObject({ status: 200, body: { applied: true } });
  });
});

describe('a stale version aimed at an option of someone else', () => {
  it.each([
    ['another business (B)', () => [suite.fixtures.b, suite.fixtures.b.stores[0]] as const],
    ['another store of the same business (A2)', () => [suite.fixtures.a, suite.fixtures.a.stores[1]] as const],
  ])('answers not found for %s, never that it changed', async (_label, victim) => {
    // Arrange
    const [owner, store] = victim();
    await suite.kit.asOwner(owner, store);
    const { id, updatedAt } = await suite.kit.createGroup('Victim');
    await suite.kit.asOwner(suite.fixtures.a);

    // Act: the right version and a wrong one must read the same
    const answers: StoreRestAnswer[] = [];
    for (const expectedUpdatedAt of [updatedAt, new Date(0).toISOString()]) {
      answers.push(
        await suite.kit.rest('PUT', pathOf(id), { ...groupInput('Taken'), expectedUpdatedAt }),
        await suite.kit.rest('PUT', `${pathOf(id)}/communes/16`, { rows: [], expectedUpdatedAt }),
      );
    }

    // Assert
    for (const answer of answers) expect(answer).toMatchObject({ status: 404, body: { code: D.NOT_FOUND } });
    await suite.kit.asOwner(owner, store);
    expect(await suite.kit.group(id)).toMatchObject({ name: 'Victim', updatedAt });
  });
});
