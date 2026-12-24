import type { Town } from '../geo/province';

/** The commune part of an ONS code is its last two digits; what is before them is the commune's first wilaya. */
const ONS_COMMUNES = 100;

/** A place name without accents, case, spaces or punctuation, so two spellings of one name are equal. */
export const nameKey = (name: string): string =>
  name
    .normalize('NFD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/g, '');

/**
 * The numbers of the wilayas the carrier may list `town` under, the present one first. The carrier lists 58 and law
 * 26-06 made 69; a commune that moved kept its ONS code, which starts with its former wilaya.
 */
export const carrierWilayasOf = ({ provinceCode, codeOns }: Pick<Town, 'provinceCode' | 'codeOns'>): number[] => [
  ...new Set([Number(provinceCode), Math.floor(codeOns / ONS_COMMUNES)]),
];
