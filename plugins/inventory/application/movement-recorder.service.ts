import type { TenantScope } from '@cod/shared';
import { MovementPlaceRequiredError, StockItemNotFoundError, StockTransactionRequiredError } from '../domain/errors';
import {
  assertMovementAllowed,
  countsTheShelf,
  damagedChangeOf,
  isMended,
  leavesCountsAlone,
  shelfChangeOf,
} from '../domain/movement';
import { flipsSoldOut } from '../domain/sellable';
import type { MovementDraft, MovementRecorderPorts } from '../domain/ports/movement-recorder.port';

export class MovementRecorder {
  constructor(private readonly ports: MovementRecorderPorts) {}

  async record(scope: TenantScope, draft: MovementDraft): Promise<void> {
    const { items, shelf, journal, events, signals, nextId, now } = this.ports;
    if (!journal.inTransaction(scope)) throw new StockTransactionRequiredError();
    assertMovementAllowed(draft);
    const variant = (await items.has(scope, draft.item)) ? await shelf.variantOf(scope, draft.item.variantId) : null;
    if (variant === null) throw new StockItemNotFoundError();
    if (!variant.isCounted && !leavesCountsAlone(draft)) throw new StockItemNotFoundError();

    await this.changeCounts(scope, draft, variant.productId);
    const movement = { ...draft, id: nextId(), productId: variant.productId, recordedAt: now() };
    await journal.append(scope, movement);
    await events.recorded(scope, movement);
    await signals.recorded(scope, movement);
  }

  private async changeCounts(scope: TenantScope, draft: MovementDraft, productId: string): Promise<void> {
    const shelfChange = shelfChangeOf(draft);
    const damagedChange = damagedChangeOf(draft);
    if (shelfChange !== 0) {
      const { item, links } = draft;
      if (links.locationId === undefined) throw new MovementPlaceRequiredError();
      const sellable = await this.ports.shelf.change(scope, item.variantId, shelfChange);
      await this.ports.places.change({ scope, storeId: item.storeId }, item.variantId, links.locationId, shelfChange);
      if (flipsSoldOut(sellable)) await this.ports.storefront.changed(scope, draft.item.storeId, productId);
    }
    if (damagedChange !== 0) await this.ports.items.changeDamaged(scope, draft.item, damagedChange);
    if (isMended(draft)) await this.ports.items.mended(scope, draft.item, draft.quantity);
    if (countsTheShelf(draft)) await this.ports.items.counted(scope, draft.item, 'shelf');
  }
}
