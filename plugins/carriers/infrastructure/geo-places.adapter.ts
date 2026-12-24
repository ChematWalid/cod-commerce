import { TOWN_DIRECTORY, type TownDirectory } from '@cod/plugin-geo';
import { isWilayaCode } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Places } from '../domain/ports/dispatch-orders.port';

/** {@link Places} on geo's town directory, which keeps the country in memory. */
@Injectable()
export class GeoPlaces implements Places {
  constructor(@Inject(TOWN_DIRECTORY) private readonly towns: TownDirectory) {}

  async check(wilayaCode: string, communeOns: number): Promise<{ wilaya: boolean; commune: boolean }> {
    if (!isWilayaCode(wilayaCode)) return { wilaya: false, commune: false };
    return { wilaya: true, commune: (await this.towns.townOf(wilayaCode, communeOns)) !== undefined };
  }
}
