import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { UnitsAtPlace } from '../../domain/locations/placed-units';
import type { LastCountDates, LastShelfCounts } from '../../domain/locations/shelf-counts';
import { totalAfter } from '../../domain/movement';
import type { ItemRef } from '../../domain/ports/movement-recorder.port';
import { ShelfCountEntity } from './shelf-count.entity';

type CountedItemRef = Pick<ItemRef, 'storeId' | 'variantId'>;
type Figures = Pick<ShelfCountEntity, 'lastCount' | 'lastCountAt' | 'mendedSinceCount'>;

@Injectable()
export class ShelfCountRepository {
  private readonly rows: TenantRepository<ShelfCountEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(ShelfCountEntity);
  }

  async lastCountsOf(scope: TenantScope, item: CountedItemRef): Promise<Omit<LastShelfCounts, 'everywhere'>> {
    const rows = await this.of(scope, item);
    return {
      atRest: rows.find(({ location }) => location?.holdsRest === true)?.lastCount ?? 0,
      perLocation: new Map(rows.map(({ locationId, lastCount }) => [locationId, lastCount])),
    };
  }

  async lastDatesOf(scope: TenantScope, item: CountedItemRef): Promise<Omit<LastCountDates, 'everywhere'>> {
    const rows = await this.of(scope, item);
    return {
      atRest: rows.find(({ location }) => location?.holdsRest === true)?.lastCountAt,
      perLocation: new Map(rows.map(({ locationId, lastCountAt }) => [locationId, lastCountAt])),
    };
  }

  async mendedAt(scope: TenantScope, item: CountedItemRef): Promise<readonly UnitsAtPlace[]> {
    return (await this.of(scope, item))
      .filter(({ mendedSinceCount }) => mendedSinceCount > 0)
      .map(({ locationId, mendedSinceCount: units }) => ({ locationId, units }));
  }

  counted(scope: TenantScope, item: CountedItemRef, locationId: string, lastCount: number): Promise<void> {
    return this.set(scope, item, locationId, { lastCount, lastCountAt: new Date(), mendedSinceCount: 0 });
  }

  async mended(scope: TenantScope, item: CountedItemRef, { locationId, units }: UnitsAtPlace): Promise<void> {
    const row = (await this.of(scope, item)).find((each) => each.locationId === locationId);
    await this.set(scope, item, locationId, { mendedSinceCount: totalAfter(row?.mendedSinceCount ?? 0, units) });
  }

  async forget(scope: TenantScope, { storeId, variantId }: CountedItemRef): Promise<void> {
    await this.rows.delete(scope, { storeId, variantId });
  }

  private of(scope: TenantScope, { storeId, variantId }: CountedItemRef): Promise<ShelfCountEntity[]> {
    return this.rows.find(scope, {
      where: { storeId, variantId },
      relations: { location: true },
      order: { locationId: 'ASC' },
    });
  }

  private async set(
    scope: TenantScope,
    { storeId, variantId }: CountedItemRef,
    locationId: string,
    figures: Partial<Figures>,
  ): Promise<void> {
    const at = { storeId, variantId, locationId };
    const changed = await this.rows.update(scope, at, figures);
    if (changed === 0) await this.rows.insert(scope, { ...at, ...figures, id: this.ids.next() });
  }
}
