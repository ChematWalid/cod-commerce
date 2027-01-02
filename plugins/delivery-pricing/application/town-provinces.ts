import type { WilayaCode } from '@cod/shared';
import type { TownDirectoryPort } from '../domain/ports/town-directory.port';

export async function provinceOfTowns(
  towns: TownDirectoryPort,
  provinceCodes: readonly WilayaCode[],
): Promise<ReadonlyMap<number, WilayaCode>> {
  const provinceOf = new Map<number, WilayaCode>();
  for (const provinceCode of provinceCodes) {
    for (const codeOns of await towns.townsOf(provinceCode)) provinceOf.set(codeOns, provinceCode);
  }
  return provinceOf;
}
