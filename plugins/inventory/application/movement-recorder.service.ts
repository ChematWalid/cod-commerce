import type { TenantScope } from '@cod/shared';
import { MovementPlaceRequiredError, StockItemNotFoundError, StockTransactionRequiredError } from '../domain/errors';
import {
  assertMovementAllowed,
  countsTheShelf,
  damagedChangeOf,
  isMended,
  isPurchase,
  isStockEntry,
  leavesCountsAlone,
  shelfChangeOf,
} from '../domain/movement';
import type { CountReach, MovementDraft, MovementRecorderPorts } from '../domain/ports/movement-recorder.port';

const ONE_LOCATION: CountReach = { countsEveryLocation: false };

export class MovementRecorder {
  constructor(private readonly ports: MovementRecorderPorts) {}

  async record(scope: TenantScope, typed: MovementDraft, reach = ONE_LOCATION): Promise<void> {
    const { items, shelf, basis, journal, events, signals, nextId, now } = this.ports;
    if (!journal.inTransaction(scope)) throw new StockTransactionRequiredError();
    assertMovementAllowed(typed);
    const variant = (await items.has(scope, typed.item)) ? await shelf.variantOf(scope, typed.item.variantId) : null;
    if (variant === null) throw new StockItemNotFoundError();
    if (!variant.isCounted && !leavesCountsAlone(typed)) throw new StockItemNotFoundError();

    const draft = countsTheShelf(typed) ? await basis.booked(scope, typed, reach) : typed;
    await this.changeQuantities(scope, draft, variant.productId);
    await this.keepCounts(scope, draft, reach);
    const isAlreadyPaid = draft.isAlreadyPaid === true && isPurchase(draft);
    const shelfCounts = await this.countsBefore(scope, draft);
    const recordedAt = draft.recordedAt ?? now();
    const movement = { ...draft, isAlreadyPaid, shelfCounts, id: nextId(), productId: variant.productId, recordedAt };
    await journal.append(scope, movement);
    await events.recorded(scope, movement);
    await signals.recorded(scope, movement);
  }

  private async countsBefore(scope: TenantScope, draft: MovementDraft): Promise<number | null> {
    if (!isStockEntry(draft)) return null;
    return (await this.ports.items.countsOf(scope, draft.item))?.shelf ?? null;
  }

  private async changeQuantities(scope: TenantScope, draft: MovementDraft, productId: string): Promise<void> {
    const shelfChange = shelfChangeOf(draft);
    const damagedChange = damagedChangeOf(draft);
    if (shelfChange !== 0) {
      const { item, links } = draft;
      if (links.locationId === undefined) throw new MovementPlaceRequiredError();
      const left = await this.ports.shelf.change(scope, item.variantId, shelfChange);
      await this.ports.places.change({ scope, storeId: item.storeId }, item.variantId, links.locationId, shelfChange);
      await this.ports.storefront.stockChanged(scope, item.storeId, [
        { productId, variantId: item.variantId, ...left },
      ]);
    }
    if (damagedChange !== 0) await this.ports.items.changeDamaged(scope, draft.item, damagedChange);
  }

  private async keepCounts(
    scope: TenantScope,
    draft: MovementDraft,
    { countsEveryLocation, answers = [] }: CountReach,
  ): Promise<void> {
    if (!isMended(draft) && !countsTheShelf(draft)) return;
    const { item, quantity } = draft;
    const { locationId } = draft.links;
    if (locationId === undefined) throw new MovementPlaceRequiredError();
    if (isMended(draft)) {
      await this.ports.items.mended(scope, item, { locationId, units: quantity });
      return;
    }
    await this.ports.items.counted(scope, item, countsEveryLocation ? 'every-location' : { locationId });
    await this.ports.basis.keepAnswers(scope, item, { shipments: draft.countedShipments ?? [], answers });
  }
}
