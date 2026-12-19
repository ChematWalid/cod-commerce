import { ProvinceReadService } from '@cod/plugin-geo';
import { isWilayaCode, type PlaceName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CommuneNames } from '../../domain/ports/order-detail.port';

/** {@link CommuneNames} over geo's reference data (it holds every commune of every wilaya, the same for all stores). */
@Injectable()
export class GeoCommuneNames implements CommuneNames {
  constructor(private readonly provinces: ProvinceReadService) {}

  async nameOf(wilayaCode: string, communeOns: string): Promise<PlaceName | null> {
    const ons = Number(communeOns);
    if (!isWilayaCode(wilayaCode) || !Number.isInteger(ons)) return null;
    const town = await this.provinces.townOf(wilayaCode, ons);
    return town === undefined ? null : { name: town.name, arabicName: town.arabicName };
  }
}
