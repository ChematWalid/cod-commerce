import type { ProvinceReadService } from '@cod/plugin-geo';
import type { Province } from '@cod/shared';
import type { CarrierPlaces } from '../../domain/ports/carrier-places.port';

/** {@link CarrierPlaces} on geo's reference data, which it keeps in memory. */
export class GeoCarrierPlaces implements CarrierPlaces {
  constructor(private readonly provinces: Pick<ProvinceReadService, 'list' | 'byCode'>) {}

  async provinceOf(code: string): Promise<Province | undefined> {
    const known = (await this.provinces.list()).some((province) => province.code === code);
    return known ? this.provinces.byCode(code) : undefined;
  }

  async all(): Promise<readonly Province[]> {
    return Promise.all((await this.provinces.list()).map(({ code }) => this.provinces.byCode(code)));
  }
}
