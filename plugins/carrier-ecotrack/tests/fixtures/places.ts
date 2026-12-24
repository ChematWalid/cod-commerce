import type { Province, Town, WilayaCode } from '@cod/shared';
import type { Places } from '../../domain/ports/places.port';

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

/** Alger, M'Sila (28), and Bou Saâda, which law 26-06 took out of M'Sila. */
export const PROVINCES: readonly Province[] = [
  provinceOf('16', 'Alger', [townOf('16', 1601, 'Alger Centre'), townOf('16', 1630, 'Bab Ezzouar')]),
  provinceOf('28', "M'Sila", [townOf('28', 2801, "M'Sila")]),
  provinceOf('68', 'Bou Saâda', [townOf('68', 2820, 'Bou Saâda')]),
];

export const PLACES: Places = {
  provinceOf: (code) => Promise.resolve(PROVINCES.find((province) => province.code === code)),
  all: () => Promise.resolve(PROVINCES),
};
