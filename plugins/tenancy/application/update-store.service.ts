import { isPlatformLanguageCode, type StoreId } from '@cod/shared';
import { UnsupportedStoreLanguageError } from '../domain/errors';
import { assertValidName } from '../domain/name';
import type { OperationContext } from '../domain/ports/operation-context';
import type { Store, StoreActor, StorePatch } from '../domain/store';
import { assertAssetInChannels } from './asset-rules';
import { requireActiveStore, requireStore } from './store-access';
import { assertReferencesOwned, withoutUnchangedReferences } from './store-reference.registry';
import type { StoreAdminPorts } from './store-admin-ports';

function assertValidPatch({ name, language }: StorePatch): void {
  if (name !== undefined) {
    assertValidName(name);
  }
  if (language !== undefined && !isPlatformLanguageCode(language)) {
    throw new UnsupportedStoreLanguageError(language);
  }
}

/** Changes a store's settings, keeping its channel's language in step (D7). */
export class UpdateStoreService {
  constructor(private readonly ports: StoreAdminPorts) {}

  /**
   * Applies `patch` in one transaction, so a refused channel update leaves the store unchanged. `store.changed` is
   * announced in the same transaction (D3204).
   *
   * @throws {@link NameInvalidError}, {@link UnsupportedStoreLanguageError}, {@link StoreNotFoundError},
   * {@link StoreArchivedError}, {@link StoreReferenceNotFoundError} or {@link StoreReferenceRequiredError}.
   */
  async update(ctx: OperationContext, actor: StoreActor, id: StoreId, patch: StorePatch): Promise<Store> {
    assertValidPatch(patch);
    const updated = await this.ports.transaction.run(ctx, (transactional) =>
      this.apply(transactional, actor, id, patch),
    );
    await this.ports.hosts.invalidate({ storeId: updated.id, subdomains: [updated.subdomain] });
    return updated;
  }

  private async apply(ctx: OperationContext, actor: StoreActor, id: StoreId, patch: StorePatch): Promise<Store> {
    const store = await requireActiveStore(this.ports.stores, ctx, actor, id);
    await this.assertLogoAllowed(ctx, store, patch);
    // Inside the transaction: the check holds the referenced row FOR SHARE until the store row is written (D3111).
    await assertReferencesOwned(this.ports.references, ctx, store, patch);
    if (patch.language !== undefined && patch.language !== store.language) {
      await this.ports.channels.updateChannelLanguage(ctx, store.channelId, patch.language);
    }
    const write = { ...withoutUnchangedReferences(store, patch), updatedAt: this.ports.clock() };
    await this.ports.stores.update(ctx, actor.businessId, id, write);
    await this.ports.lifecycle.storeChanged?.(ctx, { businessId: actor.businessId, storeId: id, change: 'settings' });
    // Read again, not merged: a reference deleted since the first read was cleared on the row meanwhile.
    return requireStore(this.ports.stores, ctx, actor, id);
  }

  private async assertLogoAllowed(ctx: OperationContext, store: Store, { logoAssetId }: StorePatch): Promise<void> {
    if (logoAssetId === undefined || logoAssetId === null || logoAssetId === store.logoAssetId) return;
    await assertAssetInChannels(this.ports.assets, ctx, logoAssetId, [store.channelId]);
  }
}
