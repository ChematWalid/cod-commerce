import type { MoveToOptionBody, TenantScope } from '@cod/shared';
import { assertShelfHolds } from '../domain/adjustment';
import { StockItemNotFoundError } from '../domain/errors';
import { OptionNotCountedError, OptionPricesDifferError, OptionRemovedError } from '../domain/option-errors';
import { mayTakeThePrice, type OptionUnits, unitsMoved } from '../domain/option-move';
import type { MovementDraft } from '../domain/ports/movement-recorder.port';
import type { OpenMissingUnits } from '../domain/ports/missing-units.port';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';
import type { GoodsAtCarriers } from '../domain/ports/stock-reads.port';
import { type KeptItem, lockKeptItems, variantOf } from './counted-item';
import { claimRequest } from './repeated-request';
import type { StockItemWriter } from './stock-item-writer';

export interface OptionMovePorts extends StockDeskPorts {
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
  readonly writer: Pick<StockItemWriter, 'adjusted'>;
  readonly goods: GoodsAtCarriers;
  readonly missing: OpenMissingUnits;
  readonly now: () => Date;
}

interface OptionPair {
  readonly source: KeptItem;
  readonly target: KeptItem;
}

interface AskedMove {
  readonly itemId: string;
  readonly units: MoveToOptionBody;
  readonly seesPrices: boolean;
}

export class MoveToOptionService {
  constructor(private readonly ports: OptionMovePorts) {}

  async move(caller: StockCaller, asked: AskedMove, request: StockRequest): Promise<'moved' | 'repeated'> {
    const { id: transferId, isRepeated } = await claimRequest(this.ports, caller, request);
    if (isRepeated) return 'repeated';
    const { units } = asked;
    const pair = await this.lockPair(caller, asked);
    const { source, target } = pair;
    const { id: locationId } = await this.ports.places.openAt(caller, units.locationId);
    const there = await this.ports.places.unitsAt(caller, [source.item.variantId], locationId);
    assertShelfHolds(there.get(source.item.variantId) ?? 0, -units.quantity);
    await this.takePrice(caller, pair, asked.seesPrices);
    await this.record(caller, pair, { units, transferId, locationId });
    for (const { variant } of [source, target]) {
      await this.ports.writer.adjusted(caller, variant, 'moved_to_option');
    }
    return 'moved';
  }

  private async lockPair(caller: StockCaller, { itemId, units: { toVariantId } }: AskedMove): Promise<OptionPair> {
    const fromVariantId = await variantOf(this.ports, caller, itemId);
    const variant = (await this.ports.products.keptVariantsOf(caller, [toVariantId])).get(toVariantId);
    if (variant === undefined || toVariantId === fromVariantId) throw new StockItemNotFoundError();
    const locked = await lockKeptItems(this.ports, caller, [fromVariantId, toVariantId]);
    const [source, target] = [locked.get(fromVariantId), locked.get(toVariantId)];
    if (source?.variant.productId !== variant.productId) throw new StockItemNotFoundError();
    if (target === undefined) throw new OptionNotCountedError();
    if (target.variant.isRemoved) throw new OptionRemovedError();
    return { source, target };
  }

  private async takePrice(caller: StockCaller, { source, target }: OptionPair, seesPrices: boolean): Promise<void> {
    const prices = { from: source.item.unitCost, to: target.item.unitCost };
    if (prices.from === prices.to) return;
    if (!mayTakeThePrice(prices, await this.unitsOf(caller, target))) {
      throw new OptionPricesDifferError(prices, seesPrices ? prices : undefined);
    }
    await this.ports.items.change(caller, target.item.id, { unitCost: prices.from });
  }

  private async unitsOf(
    caller: StockCaller,
    { item: { variantId, damagedQty: damaged } }: KeptItem,
  ): Promise<OptionUnits> {
    const { shelf, goods, missing } = this.ports;
    const levels = (await shelf.levelsOf(caller.scope, [variantId])).get(variantId);
    const withCarrier = (await goods.atCarrierOf(caller.scope, [caller.storeId])).get(variantId) ?? 0;
    const { onHand = 0, allocated: held = 0 } = levels ?? {};
    return { onHand, damaged, held, withCarrier, missing: await missing.openUnitsOf(caller, variantId) };
  }

  private async record(
    { scope, storeId, actorId }: StockCaller,
    { source, target }: OptionPair,
    { units, transferId, locationId }: { units: MoveToOptionBody; transferId: string; locationId: string },
  ): Promise<void> {
    const { unitCost } = source.item;
    const recordedAt = this.ports.now();
    const itemOf = ({ variant: { variantId, name, sku } }: KeptItem) => ({ storeId, variantId, name, sku });
    for (const moved of unitsMoved(units)) {
      const links = moved.bucket === 'shelf' ? { transferId, locationId } : { transferId };
      const side = { ...moved, unitCost, links, actorId, recordedAt };
      await this.ports.movements.record(scope, { ...side, item: itemOf(source), direction: 'out' });
      await this.ports.movements.record(scope, {
        ...side,
        ...{ item: itemOf(target), direction: 'in' },
        previousUnitCost: target.item.unitCost === unitCost ? null : target.item.unitCost,
      });
    }
  }
}
