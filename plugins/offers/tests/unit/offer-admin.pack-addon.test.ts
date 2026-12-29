import type { OfferInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { anAddonConfig } from '../support/addon';
import { setUpOfferAdmin } from '../support/offer-admin';
import { scopeA } from '../support/offer-records';

type Target = NonNullable<OfferInput['targets']>[number];

const ctx = asOperationContext({});
const REFUSED = { code: 'offers.addon-pack-unsupported' };
const PACK_REFS: readonly (readonly [string, Target])[] = [
  ['the pack as a product', { role: 'addon', refType: 'product', refId: '9' }],
  ['a variant of the pack', { role: 'addon', refType: 'variant', refId: '90' }],
];
const PLAIN: Target = { role: 'addon', refType: 'variant', refId: '12' };

const offering = (...targets: Target[]): OfferInput => ({
  kind: 'addon',
  title: 'Add a scarf',
  config: anAddonConfig(targets.some(({ role }) => role === 'buy') ? { condition: 'targets' } : {}),
  targets,
});

const setUp = () => {
  const admin = setUpOfferAdmin();
  const becomePacks = () => {
    admin.targets.packs.productIds.push('9');
    admin.targets.packs.variantIds.push('90');
  };
  return { ...admin, becomePacks };
};

describe('OfferAdminService: a pack as an add-on (D6718)', () => {
  it.each(PACK_REFS)('refuses to create an offer naming %s, writing no row', async (_name, target) => {
    // Arrange
    const { service, tables, becomePacks } = setUp();
    becomePacks();

    // Act
    const creating = service.createDraft(ctx, scopeA, offering(PLAIN, target));

    // Assert
    await expect(creating).rejects.toMatchObject(REFUSED);
    expect(tables.offerRows).toEqual([]);
  });

  it.each(PACK_REFS)('refuses to add %s, and any edit of an offer that already names it', async (_name, target) => {
    // Arrange
    const { service, becomePacks } = setUp();
    const plain = await service.createDraft(ctx, scopeA, offering(PLAIN));
    const old = await service.createDraft(ctx, scopeA, offering(target));
    becomePacks();

    // Act
    const adding = service.update(ctx, scopeA, plain.id, { targets: [PLAIN, target] });
    const renaming = service.update(ctx, scopeA, old.id, { title: 'Renamed' });

    // Assert
    await expect(adding).rejects.toMatchObject(REFUSED);
    await expect(renaming).rejects.toMatchObject(REFUSED);
    await expect(service.update(ctx, scopeA, old.id, { targets: [PLAIN] })).resolves.toMatchObject({ version: 2 });
  });

  it.each(PACK_REFS)('refuses to publish, resume or duplicate an offer naming %s', async (_name, target) => {
    // Arrange
    const { service, lifecycle, tables, becomePacks } = setUp();
    const draft = await service.createDraft(ctx, scopeA, offering(target));
    const paused = await service.createDraft(ctx, scopeA, offering(target));
    await lifecycle.publish(ctx, scopeA, paused.id);
    await lifecycle.pause(ctx, scopeA, paused.id);
    becomePacks();

    // Act
    const refused = [
      await lifecycle.publish(ctx, scopeA, draft.id).catch((error: unknown) => error),
      await lifecycle.resume(ctx, scopeA, paused.id).catch((error: unknown) => error),
      await lifecycle.duplicate(ctx, scopeA, draft.id).catch((error: unknown) => error),
    ];

    // Assert
    expect(refused).toEqual([1, 2, 3].map(() => expect.objectContaining(REFUSED) as unknown));
    expect(tables.offerRows).toHaveLength(2);
  });

  it('lets a pack be what the buyer must buy', async () => {
    // Arrange
    const { service, becomePacks } = setUp();
    becomePacks();
    const input = offering(PLAIN, { role: 'buy', refType: 'product', refId: '9' });

    // Act
    const draft = await service.createDraft(ctx, scopeA, input);

    // Assert
    expect(draft.targets).toHaveLength(2);
  });
});
