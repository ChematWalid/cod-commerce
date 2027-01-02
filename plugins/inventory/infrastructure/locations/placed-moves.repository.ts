import { parcelUnsettledSql } from '@cod/plugin-carriers';
import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { UnitsAtPlace } from '../../domain/locations/placed-units';
import type { PlacedMove, PlacedMoves, ShippingOrder } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { GoodsMoveEntity } from '../goods-move.entity';
import { MovementPlaceEntity } from './movement-place.entity';

const ORDER_OF_MOVE = `ordered."businessId" = move."businessId" AND ordered.id = move."codOrderId"`;
const AWAITS_ANSWER = `EXISTS (SELECT 1 FROM parcel sent WHERE sent."businessId" = ordered."businessId"
  AND sent."codOrderId" = ordered.id AND sent."fulfilmentId" = fulfilment.id AND ${parcelUnsettledSql('sent')})`;

const IS_BEING_SENT = `EXISTS (SELECT 1 FROM parcel sent WHERE sent."businessId" = ordered."businessId"
  AND sent."codOrderId" = ordered.id AND sent.state = 'dispatching')`;

@Injectable()
export class PlacedMovesRepository implements PlacedMoves {
  private readonly moves: TenantRepository<GoodsMoveEntity>;
  private readonly places: TenantRepository<MovementPlaceEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.moves = repositories.for(GoodsMoveEntity);
    this.places = repositories.for(MovementPlaceEntity);
  }

  async ofFulfilment({ scope, storeId }: StoreScope, fulfilmentId: string): Promise<readonly PlacedMove[]> {
    const moves = await this.moves.find(scope, { where: { storeId, fulfilmentId }, order: { movementId: 'ASC' } });
    const places = await this.placesOf(
      scope,
      moves.map(({ movementId }) => movementId),
    );
    return moves.map(({ movementId, variantId, units, isCounted, unitCost, shelfCounts }) => ({
      ...{ movementId, variantId, units, isCounted, unitCost, shelfCounts },
      places: places.get(movementId) ?? [],
    }));
  }

  async placesOf(
    scope: TenantScope,
    movementIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsAtPlace[]>> {
    const places = new Map<string, readonly UnitsAtPlace[]>();
    if (movementIds.length === 0) return places;
    const rows = await this.places.find(scope, { where: { movementId: In([...movementIds]) }, order: { id: 'ASC' } });
    for (const { movementId, locationId, units } of rows) {
      places.set(movementId, [...(places.get(movementId) ?? []), { locationId, units }]);
    }
    return places;
  }

  async add({ scope, storeId }: StoreScope, movementId: string, places: readonly UnitsAtPlace[]): Promise<void> {
    for (const { locationId, units } of places) {
      await this.places.insert(scope, { id: this.ids.next(), storeId, movementId, locationId, units });
    }
  }

  ordersShippingFrom({ scope, storeId }: StoreScope, locationId: string): Promise<readonly ShippingOrder[]> {
    return tenantQuery(scope, this.places, 'place')
      .innerJoin('place.move', 'move')
      .innerJoin('move.fulfilment', 'fulfilment', `fulfilment.state = 'Pending'`)
      .innerJoin('cod_order', 'ordered', ORDER_OF_MOVE)
      .andWhere('place.storeId = :storeId AND place.locationId = :locationId', { storeId, locationId })
      .select('ordered.id::text', 'codOrderId')
      .addSelect('ordered."orderNumber"', 'orderNumber')
      .addSelect(AWAITS_ANSWER, 'isAwaitingAnswer')
      .addSelect(IS_BEING_SENT, 'isBeingSent')
      .groupBy('place.movementId')
      .addGroupBy('ordered.id')
      .addGroupBy('fulfilment.id')
      .having('sum(place.units) <> 0')
      .orderBy('ordered.id')
      .getRawMany<ShippingOrder>();
  }
}
