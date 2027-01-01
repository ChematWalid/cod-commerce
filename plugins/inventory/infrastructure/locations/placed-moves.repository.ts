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
import type { PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { GoodsMoveEntity } from '../goods-move.entity';
import { MovementPlaceEntity } from './movement-place.entity';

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
    return moves.map(({ movementId, variantId, units, isCounted, unitCost, shelfCounts, retakenCounts }) => ({
      ...{ movementId, variantId, units, isCounted, unitCost, shelfCounts, retakenCounts },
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

  async retaken({ scope, storeId }: StoreScope, movementId: string, retakenCounts: number): Promise<void> {
    await this.moves.update(scope, { storeId, movementId }, { retakenCounts });
  }

  async isSendingFrom({ scope, storeId }: StoreScope, locationId: string): Promise<boolean> {
    const row = await tenantQuery(scope, this.places, 'place')
      .innerJoin('place.move', 'move')
      .innerJoin('move.fulfilment', 'fulfilment', `fulfilment.state = 'Pending'`)
      .andWhere('place.storeId = :storeId AND place.locationId = :locationId', { storeId, locationId })
      .select('place.movementId', 'movementId')
      .groupBy('place.movementId')
      .having('sum(place.units) <> 0')
      .limit(1)
      .getRawOne<object>();
    return row !== undefined;
  }
}
