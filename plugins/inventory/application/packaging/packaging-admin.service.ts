import {
  ACTIVITY_ACTIONS as A,
  type AdjustPackagingBody,
  PACKAGINGS_PER_STORE_MAX,
  type PackagingChange,
  type PackagingDetails,
} from '@cod/shared';
import { assertReceivedIfPaid, assertShelfHolds, movementsOfAdjustment } from '../../domain/adjustment';
import { damagedAfter } from '../../domain/movement';
import {
  PackagingNotFoundError,
  PackagingProductNotFoundError,
  TooManyPackagingsError,
} from '../../domain/packaging/errors';
import { hasBecomeLow, type Packaging } from '../../domain/packaging/packaging';
import type { StoreLocations } from '../../domain/ports/locations.port';
import type {
  PackagedProducts,
  PackagingActivityLog,
  PackagingLinks,
  Packagings,
  PackagingTelemetry,
} from '../../domain/ports/packaging.port';
import type { StockCaller, StockRequest, StockRequests } from '../../domain/ports/stock-desk.port';
import { claimRequest, isRepeated } from '../repeated-request';
import type { PackagingRecorder } from './packaging-recorder.service';

export interface PackagingAdminPorts {
  readonly packagings: Packagings;
  readonly links: Pick<PackagingLinks, 'ofStore' | 'replace'>;
  readonly products: PackagedProducts;
  readonly locations: Pick<StoreLocations, 'lock'>;
  readonly requests: StockRequests;
  readonly recorder: Pick<PackagingRecorder, 'record'>;
  readonly activity: PackagingActivityLog;
  readonly telemetry: PackagingTelemetry;
  readonly now: () => Date;
}

type EditedField = Exclude<keyof PackagingChange, 'isArchived'>;

const areSameIds = (some: readonly string[], others: readonly string[]): boolean =>
  some.length === others.length && some.every((id) => others.includes(id));

function fieldsEditedBy(
  { name, price, lowQuantity, productIds }: PackagingChange,
  packaging: Packaging,
  linkedIds: readonly string[],
): readonly EditedField[] {
  const edits: readonly [EditedField, boolean][] = [
    ['name', name !== undefined && name !== packaging.name],
    ['price', price !== undefined && price !== packaging.unitPrice],
    ['lowQuantity', lowQuantity !== undefined && lowQuantity !== packaging.lowQuantity],
    ['productIds', productIds !== undefined && !areSameIds(productIds, linkedIds)],
  ];
  return edits.filter(([, isEdited]) => isEdited).map(([field]) => field);
}

export class PackagingAdminService {
  constructor(private readonly ports: PackagingAdminPorts) {}

  async create(caller: StockCaller, details: PackagingDetails, request: StockRequest): Promise<string> {
    const { id, isRepeated: isMade } = await claimRequest(this.ports, caller, request);
    if (isMade) return id;
    await this.assertRoomForAnother(caller);
    await this.assertOwnProducts(caller, details.productIds);
    const { name, price: unitPrice = null, lowQuantity, productIds, quantity, isAlreadyPaid } = details;
    const packaging = { id, name, unitPrice, lowQuantity, availableQty: 0, damagedQty: 0, archivedAt: null };
    await this.ports.packagings.insert(caller, packaging);
    await this.ports.links.replace(caller, id, productIds);
    if (quantity > 0) {
      await this.ports.recorder.record(caller, packaging, {
        ...{ reason: 'received', bucket: 'shelf', direction: 'in', quantity },
        ...{ unitCost: unitPrice, isAlreadyPaid, links: {}, actorId: caller.actorId },
      });
    }
    await this.ports.activity.recordPackaging(caller, { action: A.PACKAGING_CREATED, packagingId: id, name });
    return id;
  }

  async change(caller: StockCaller, packagingId: string, change: PackagingChange): Promise<void> {
    const before = await this.locked(caller, packagingId);
    const linkedIds = ((await this.ports.links.ofStore(caller)).get(packagingId) ?? []).map(({ id }) => id);
    const changedFields = fieldsEditedBy(change, before, linkedIds);
    if (change.productIds !== undefined && changedFields.includes('productIds')) {
      await this.assertOwnProducts(caller, change.productIds);
      await this.ports.links.replace(caller, packagingId, change.productIds);
    }
    const after = this.changedBy(change, before);
    const { name, unitPrice, lowQuantity, archivedAt } = after;
    await this.ports.packagings.change(caller, packagingId, { name, unitPrice, lowQuantity, archivedAt });
    if (hasBecomeLow(before, after)) await this.ports.telemetry.becameLow(caller, after);
    if (changedFields.includes('price')) await this.tellPrice(caller, before, after);
    await this.tellChange(caller, { before, after, changedFields });
  }

  async adjust(
    caller: StockCaller,
    packagingId: string,
    adjustment: AdjustPackagingBody,
    request: StockRequest,
  ): Promise<void> {
    assertReceivedIfPaid(adjustment);
    if (await isRepeated(this.ports, caller, request)) return;
    const { delta, reason, note = null, isAlreadyPaid } = adjustment;
    let packaging = await this.locked(caller, packagingId);
    assertShelfHolds(packaging.availableQty, delta);
    if (reason === 'damaged' && delta > 0) damagedAfter(packaging.damagedQty, -delta);
    for (const movement of movementsOfAdjustment(adjustment)) {
      packaging = await this.ports.recorder.record(caller, packaging, {
        ...movement,
        ...{ unitCost: packaging.unitPrice, isAlreadyPaid, note, links: {}, actorId: caller.actorId },
      });
    }
    const { name } = packaging;
    await this.ports.activity.recordPackaging(caller, { action: A.PACKAGING_ADJUSTED, packagingId, name, reason });
  }

  private async assertRoomForAnother(caller: StockCaller): Promise<void> {
    await this.ports.locations.lock(caller, 'update');
    const kept = await this.ports.packagings.ofStore(caller);
    if (kept.length >= PACKAGINGS_PER_STORE_MAX) throw new TooManyPackagingsError();
  }

  private async assertOwnProducts(caller: StockCaller, productIds: readonly string[]): Promise<void> {
    if (!(await this.ports.products.areOfStore(caller, productIds))) throw new PackagingProductNotFoundError();
  }

  private async locked(caller: StockCaller, packagingId: string): Promise<Packaging> {
    const [packaging] = await this.ports.packagings.lock(caller, [packagingId]);
    if (packaging === undefined) throw new PackagingNotFoundError();
    return packaging;
  }

  private changedBy({ name, price, lowQuantity, isArchived }: PackagingChange, before: Packaging): Packaging {
    const archivedAt = isArchived === true ? (before.archivedAt ?? this.ports.now()) : null;
    return {
      ...before,
      name: name ?? before.name,
      unitPrice: price === undefined ? before.unitPrice : price,
      lowQuantity: lowQuantity === undefined ? before.lowQuantity : lowQuantity,
      archivedAt: isArchived === undefined ? before.archivedAt : archivedAt,
    };
  }

  private async tellPrice(caller: StockCaller, before: Packaging, after: Packaging): Promise<void> {
    await this.ports.recorder.record(caller, after, {
      ...{ reason: 'price_change', bucket: 'shelf', direction: 'none', quantity: 0 },
      ...{ unitCost: after.unitPrice, previousUnitCost: before.unitPrice, links: {}, actorId: caller.actorId },
    });
  }

  private async tellChange(
    caller: StockCaller,
    { before, after, changedFields }: { before: Packaging; after: Packaging; changedFields: readonly EditedField[] },
  ): Promise<void> {
    const { activity } = this.ports;
    const named = { packagingId: after.id, name: after.name };
    if (changedFields.length > 0) {
      await activity.recordPackaging(caller, { action: A.PACKAGING_UPDATED, ...named, changedFields });
    }
    if ((before.archivedAt === null) === (after.archivedAt === null)) return;
    const action = after.archivedAt === null ? A.PACKAGING_RESTORED : A.PACKAGING_ARCHIVED;
    await activity.recordPackaging(caller, { action, ...named });
  }
}
