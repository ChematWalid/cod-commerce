import type { Province } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { trackingRequest } from '../api';

const PROVINCES_KEY = ['tracking-places'] as const;
/** Geo reference data never changes while the page is open. */
const FOREVER = Number.POSITIVE_INFINITY;

export type PlaceName = (wilayaCode: string, communeOns: number) => string;

/** "Commune, Wilaya" in the dashboard's language from the public geo reference; the wilaya code until it loads. */
export function usePlaceNames(wilayaCodes: readonly string[]): PlaceName {
  const { i18n } = useLingui();
  const nameOf = (place: { readonly name: string; readonly arabicName: string }): string =>
    i18n.locale.startsWith('ar') ? place.arabicName : place.name;
  const provinces = useQuery({
    queryKey: PROVINCES_KEY,
    queryFn: () => trackingRequest<readonly Province[]>('/provinces'),
    staleTime: FOREVER,
  });
  const towns = useQueries({
    queries: [...new Set(wilayaCodes)].map((code) => ({
      queryKey: [...PROVINCES_KEY, code],
      queryFn: () => trackingRequest<Province>(`/provinces/code/${code}`),
      staleTime: FOREVER,
    })),
    combine: (results) => results.flatMap((result) => result.data?.towns ?? []),
  });
  return (wilayaCode, communeOns) => {
    const wilaya = provinces.data?.find((province) => province.code === wilayaCode);
    const commune = towns.find((town) => town.codeOns === communeOns);
    const wilayaName = wilaya === undefined ? wilayaCode : nameOf(wilaya);
    return commune === undefined
      ? wilayaName
      : i18n._('tracking.place', { commune: nameOf(commune), wilaya: wilayaName });
  };
}
