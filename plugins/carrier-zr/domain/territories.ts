import { carrierWilayasOf, nameKey, type Town } from '@cod/shared';
import type { Territory } from './answers';

/** The carrier's wilayas and communes, found by our town. */
export class TerritoryIndex {
  private readonly wilayas: ReadonlyMap<number, Territory>;
  private readonly communes = new Map<string, Territory[]>();

  constructor(territories: readonly Territory[]) {
    const wilayas = new Map<number, Territory>();
    for (const territory of territories) {
      const { level, code, parentId, name } = territory;
      if (level === 'wilaya' && typeof code === 'number') wilayas.set(code, territory);
      if (level !== 'commune' || typeof parentId !== 'string') continue;
      const key = `${parentId}|${nameKey(name)}`;
      this.communes.set(key, [...(this.communes.get(key) ?? []), territory]);
    }
    this.wilayas = wilayas;
  }

  /** The first of the wilayas `town` may be listed under that the carrier has. */
  wilayaOf(town: Pick<Town, 'provinceCode' | 'codeOns'>): Territory | undefined {
    return carrierWilayasOf(town)
      .map((code) => this.wilayas.get(code))
      .find((wilaya) => wilaya !== undefined);
  }

  /** The commune of `wilaya` with the town's name; undefined when there is none, or more than one. */
  communeOf(wilaya: Territory, { name }: Pick<Town, 'name'>): Territory | undefined {
    const [commune, ...others] = this.communes.get(`${wilaya.id}|${nameKey(name)}`) ?? [];
    return others.length > 0 ? undefined : commune;
  }
}
