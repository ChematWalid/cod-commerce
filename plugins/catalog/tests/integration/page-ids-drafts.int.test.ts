import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { describe, expect, it } from 'vitest';
import { toCoreId } from '../../index';
import { rawId } from './catalog-kit';
import { contextOn, factsSuite, scopeOf } from './facts-kit';

const suite = factsSuite(1020, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

describe('the walk of the products of a store', () => {
  it('pageIds leaves drafts out when asked, and reads them otherwise', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const store = b.stores[0];
    await suite.kit.asOwner(b, store);
    const draft = await suite.kit.createProduct({ title: 'Sweep lamp draft', status: 'draft' });
    const active = await suite.kit.createProduct({ title: 'Sweep lamp active', status: 'active' });
    const ctx = await contextOn(suite, store.channelToken);
    const page = { after: null, take: 10, search: 'Sweep lamp' };

    // Act
    const all = await suite.reader.pageIds(ctx, scopeOf(b, store), page);
    const shown = await suite.reader.pageIds(ctx, scopeOf(b, store), { ...page, withoutDrafts: true });

    // Assert
    const [draftId, activeId] = [toCoreId(rawId(draft.id)), toCoreId(rawId(active.id))];
    expect(all.ids).toEqual([activeId, draftId]);
    expect(shown.ids).toEqual([activeId]);
  });
});
