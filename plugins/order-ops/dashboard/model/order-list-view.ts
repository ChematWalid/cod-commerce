import type { OrderListTab } from '@cod/shared';
import type { OrderTabCountDto } from '../dto';

/** A wilaya or commune as the geo reference answers it: a Latin and an Arabic name. */
export interface PlaceNames {
  readonly name: string;
  readonly arabicName: string;
}

/** The Arabic dashboard reads Arabic place names, the others the Latin ones. */
export const placeNameOf = (place: PlaceNames, locale: string): string =>
  locale.startsWith('ar') ? place.arabicName : place.name;

/** A tab's count and whether it is a floor ("1000+"); null until the counts load or when the tab has none. */
export function tabCountOf(
  counts: readonly OrderTabCountDto[] | undefined,
  tab: OrderListTab,
): { readonly count: number; readonly capped: boolean } | null {
  const found = counts?.find((entry) => entry.tab === tab);
  return found === undefined ? null : { count: found.count, capped: found.capped };
}
