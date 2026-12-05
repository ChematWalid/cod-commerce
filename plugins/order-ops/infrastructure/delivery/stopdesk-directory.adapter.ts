import { ProvinceReadService } from '@cod/plugin-geo';
import type { StoreId, Town, WilayaCode } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { StopdeskDirectory } from '../../application/delivery/delivery-options.service';

/** {@link StopdeskDirectory} over geo's communes as the store offers them (D3106), the only geo import of order-ops. */
@Injectable()
export class GeoStopdeskDirectory implements StopdeskDirectory {
  constructor(private readonly provinces: ProvinceReadService) {}

  async stopdesksOf(storeId: string, provinceCode: WilayaCode): Promise<readonly Town[]> {
    const towns = await this.provinces.storeTownsOf(storeId as StoreId, provinceCode);
    return towns.filter((town) => town.isStopdesk);
  }
}
