import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { GetPackService } from '../../application/get-pack.service';
import { PackContentsReader } from '../../infrastructure/pack-contents.reader';
import { CTX, packWorld, SCOPE_A, SCOPE_B } from '../fakes/pack-world';
import { aDefinition, aProduct } from '../support/builders';

const PACK = '30';
const ctx = CTX as unknown as RequestContext;

describe('what a pack is made of', () => {
  it('names each product once, and only to the store that has the pack', async () => {
    const { ports, packs, catalog } = packWorld();
    const line = { variantId: null, quantity: 1 };
    const components = ['12', '11', '12'].map((productId) => ({ productId, ...line }));
    catalog.put(SCOPE_A, aProduct({ id: PACK, type: 'pack' }), aProduct({ id: '31', type: 'pack' }));
    await packs.save(CTX, SCOPE_A, { productId: PACK, status: 'ok', definition: aDefinition({ components }) });
    const reader = new PackContentsReader(new GetPackService(ports));

    expect(await reader.productIdsIn(ctx, SCOPE_A, PACK)).toEqual(['12', '11']);
    expect(await reader.productIdsIn(ctx, SCOPE_A, '31')).toEqual([]);
    expect(await reader.productIdsIn(ctx, SCOPE_B, PACK)).toEqual([]);
  });
});
