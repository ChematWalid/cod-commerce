import type { CollectionsView, CollectionView } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { expect, it } from 'vitest';
import { collectionsKit } from './collections-kit';

const VIEW = 'finance.carrier-cash.view';
const kit = collectionsKit(971);
const { a, b, collected, order, payouts, sql, store } = kit;

const namesIn = async (): Promise<CollectionsView['members']> =>
  ((await payouts({ limit: '100' })).body as CollectionsView).members;

const paidIn = async (business: BusinessFixture, body = {}): Promise<CollectionView> => {
  const carrier = await kit.makeCarrier(business.businessId);
  await order(business, carrier, 1_000);
  return collected(carrier, body);
};
const nameOf = async (email: string): Promise<string | undefined> => {
  const [row] = await sql<{ name: string }>(
    `SELECT "firstName" || ' ' || "lastName" AS name FROM administrator WHERE "emailAddress" = $1`,
    [email],
  );
  return row?.name;
};

it('names the owner and a removed member to a member who only sees the cash', async () => {
  const byOwner = await paidIn(a());
  const walletId = await kit.made();
  const member = await store().signInAsMember(a(), ['finance.collections.record', VIEW]);
  const byMember = await paidIn(a(), { walletId });
  await sql('UPDATE administrator SET "deletedAt" = now() WHERE "emailAddress" = $1', [member.email]);
  await store().signInAsMember(a(), [VIEW]);

  const members = await namesIn();

  expect(members[byOwner.actorId ?? '']).toBe(await nameOf(a().owner.email));
  expect(members[byMember.actorId ?? '']).toBe(await nameOf(member.email));
});

it('never names a member of another business', async () => {
  await store().asOwner(b());
  const theirs = await paidIn(b());
  await store().asOwner(a());
  const ours = await paidIn(a());
  await sql('UPDATE carrier_collection SET "actorId" = $1 WHERE id = $2', [theirs.actorId, ours.id]);

  const members = await namesIn();

  expect(theirs.actorId).not.toBeNull();
  expect(members).not.toHaveProperty(theirs.actorId ?? '');
});
