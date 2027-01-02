import { provinceSchema, townSchema, WILAYAS } from '@cod/shared';
import { z } from 'zod';
import type { GeoSeed } from '../../domain/geo-seed';
// A JSON import, never an fs read, so the seed ships in `dist` and the migrate image (D3116). This module is not
// named `geo-seed.ts`: Node resolves `./geo-seed` to the `.json` file before a `.ts` one.
import seedFile from './geo-seed.json';

const provincesSchema = z.array(provinceSchema.omit({ id: true, towns: true }));
const geoSeedFileSchema = z.object({ towns: z.array(townSchema.omit({ id: true })) });

/**
 * The wilayas of the shared list and the communes of `geo-seed.json`, checked against the shared schemas.
 * @throws {z.ZodError} when a file breaks the schemas: the boot fails instead of seeding bad rows.
 */
export function loadGeoSeed(): GeoSeed {
  const provinces = WILAYAS.map(({ code, names, spellings }) => ({
    code,
    name: names?.fr,
    arabicName: names?.ar,
    names: spellings,
  }));
  return { provinces: provincesSchema.parse(provinces), ...geoSeedFileSchema.parse(seedFile) };
}
