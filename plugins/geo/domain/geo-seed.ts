import type { Province, Town } from '@cod/shared';

/** A wilaya as the seed holds it: the API shape without its derived `id` and its `towns`. */
export type ProvinceSeed = Omit<Province, 'id' | 'towns'>;

/** A commune as the seed holds it: the API shape without its derived `id` (`String(codeOns)`). */
export type TownSeed = Omit<Town, 'id'>;

/** The geo reference data of law 26-06 (D3123): every wilaya and commune. */
export interface GeoSeed {
  readonly provinces: readonly ProvinceSeed[];
  readonly towns: readonly TownSeed[];
}

/** The stored geo data: what is offered, and the communes that left the seed, which old orders still name. */
export interface GeoReference extends GeoSeed {
  readonly formerTowns: readonly TownSeed[];
}

/** How many wilayas and communes one converge wrote, and how many communes it switched off. */
export interface GeoSeedCounts {
  readonly provinces: number;
  readonly towns: number;
  readonly switchedOff: number;
}
