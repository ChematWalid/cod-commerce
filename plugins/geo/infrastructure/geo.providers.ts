import type { Provider } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { type GeoLogger, GeoSeedService } from '../application/geo-seed.service';
import { ProvinceReadService } from '../application/province-read.service';
import type { SingleSourceRegistry } from '../application/single-source.registry';
import {
  GEO_LOGGER,
  GEO_REFERENCE_READER,
  GEO_SEED,
  GEO_SEED_STORE,
  SERVED_STORES,
  TOWN_AVAILABILITY,
  TOWN_AVAILABILITY_REGISTRAR,
  TOWN_DIRECTORY,
} from '../application/tokens';
import { newTownAvailabilityRegistry } from '../application/town-availability.registry';
import { GEO_LOG_CONTEXT } from '../domain/constants';
import type { GeoSeed } from '../domain/geo-seed';
import type { GeoReferenceReader } from '../domain/ports/geo-reference-reader.port';
import type { GeoSeedStore } from '../domain/ports/geo-seed-store.port';
import type { ServedStores } from '../domain/ports/served-stores.port';
import type { TownAvailabilitySource } from '../domain/ports/town-availability.port';
import { loadGeoSeed } from './seed/load-geo-seed';
import { TenancyServedStores } from './tenancy-served-stores.adapter';
import { TypeOrmGeoReferenceReader } from './typeorm-geo-reference.reader';
import { TypeOrmGeoSeedStore } from './typeorm-geo-seed.store';

const geoLogger: GeoLogger = {
  info: (message) => {
    Logger.info(message, GEO_LOG_CONTEXT);
  },
};

/** The seed side: the parsed seed file, the upsert store and the converge service (D3116). */
const SEED_PROVIDERS: Provider[] = [
  { provide: GEO_LOGGER, useValue: geoLogger },
  { provide: GEO_SEED, useFactory: loadGeoSeed },
  TypeOrmGeoSeedStore,
  { provide: GEO_SEED_STORE, useExisting: TypeOrmGeoSeedStore },
  {
    provide: GeoSeedService,
    useFactory: (store: GeoSeedStore, seed: GeoSeed, logger: GeoLogger) => new GeoSeedService(store, seed, logger),
    inject: [GEO_SEED_STORE, GEO_SEED, GEO_LOGGER],
  },
];

/**
 * The read side of the provinces routes: the tables, the served stores, the availability seam, and the
 * town directory delivery pricing reads.
 */
const READ_PROVIDERS: Provider[] = [
  { provide: TOWN_AVAILABILITY, useFactory: newTownAvailabilityRegistry },
  { provide: TOWN_AVAILABILITY_REGISTRAR, useExisting: TOWN_AVAILABILITY },
  TypeOrmGeoReferenceReader,
  { provide: GEO_REFERENCE_READER, useExisting: TypeOrmGeoReferenceReader },
  TenancyServedStores,
  { provide: SERVED_STORES, useExisting: TenancyServedStores },
  {
    provide: ProvinceReadService,
    useFactory: (
      reader: GeoReferenceReader,
      stores: ServedStores,
      availability: SingleSourceRegistry<TownAvailabilitySource>,
    ) => new ProvinceReadService({ reader, stores, availability }),
    inject: [GEO_REFERENCE_READER, SERVED_STORES, TOWN_AVAILABILITY],
  },
  // The read service caches the communes once per process, so the directory shares that one read (D3128).
  { provide: TOWN_DIRECTORY, useExisting: ProvinceReadService },
];

/** Every provider of the geo plugin. */
export const GEO_PROVIDERS: Provider[] = [...SEED_PROVIDERS, ...READ_PROVIDERS];
