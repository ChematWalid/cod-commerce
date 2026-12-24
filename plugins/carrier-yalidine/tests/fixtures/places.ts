import type { Province, Town, WilayaCode } from '@cod/shared';
import type { Places } from '../../domain/ports/places.port';
import { type FakeYalidine, listed } from './fake-yalidine';

export const townOf = (provinceCode: WilayaCode, codeOns: number, name: string): Town => ({
  id: String(codeOns),
  provinceCode,
  codeOns,
  name,
  arabicName: name,
  names: [],
  isStopdesk: true,
  isHomeDelivery: true,
});

export const provinceOf = (code: WilayaCode, name: string, towns: Town[]): Province => ({
  id: code,
  code,
  name,
  arabicName: name,
  names: [],
  towns,
});

/** Alger, Béjaïa, and Bou Saâda, which law 26-06 took out of M'Sila (28). */
export const PROVINCES: readonly Province[] = [
  provinceOf('06', 'Béjaïa', [townOf('06', 601, 'Béjaïa'), townOf('06', 640, 'Aït R’zine')]),
  provinceOf('16', 'Alger', [townOf('16', 1601, 'Alger Centre'), townOf('16', 1630, 'Bab Ezzouar')]),
  provinceOf('28', "M'Sila", [townOf('28', 2801, "M'Sila")]),
  provinceOf('68', 'Bou Saâda', [townOf('68', 2820, 'Bou Saâda')]),
];

export const PLACES: Places = {
  provinceOf: (code) => Promise.resolve(PROVINCES.find((province) => province.code === code)),
  all: () => Promise.resolve(PROVINCES),
};

export const wilaya = (id: number, name: string, is_deliverable = 1) => ({ id, name, is_deliverable });
export const commune = (id: number, wilaya_id: number, name: string, is_deliverable = 1) => ({
  id,
  wilaya_id,
  name,
  is_deliverable,
});
export const center = (center_id: number, commune_name: string, wilaya_name: string) => ({
  center_id,
  commune_name,
  wilaya_name,
});

export const WILAYAS = [wilaya(6, 'Bejaia'), wilaya(16, 'Alger'), wilaya(28, 'MSila')];
export const COMMUNES = [
  commune(601, 6, 'Bejaia'),
  commune(640, 6, 'Ait-Rzine'),
  commune(1601, 16, 'Alger-Centre'),
  commune(1630, 16, 'Bab Ezzouar'),
  commune(2801, 28, 'M sila'),
  commune(2820, 28, 'Bou Saada'),
];
export const CENTERS = [
  center(163, 'Bab ezzouar', 'Alger'),
  center(161, 'Bab ezzouar', 'Alger'),
  center(160, 'Bir Mourad Rais', 'Alger'),
];

/** The carrier's three lists, filtered by the wilaya of the query as the real ones say they are. */
export function withPlaces(carrier: FakeYalidine): FakeYalidine {
  const names = new Map(WILAYAS.map(({ id, name }) => [String(id), name]));
  const asked = (url: URL): string => url.searchParams.get('wilaya_id') ?? '';
  return carrier
    .on('GET /v1/wilayas/', listed(WILAYAS))
    .on('GET /v1/communes/', ({ url }) => listed(COMMUNES.filter((row) => String(row.wilaya_id) === asked(url))))
    .on('GET /v1/centers/', ({ url }) => listed(CENTERS.filter((row) => row.wilaya_name === names.get(asked(url)))));
}
