import type { WilayaCode } from '@cod/shared';
import type { CommuneRateRow } from './fee-group';
import type { CommuneRowsChange } from './ports/fee-group-repository.port';

/** The stored fields of a commune row besides its keys. */
const COMMUNE_FIELDS = [
  'baseHome',
  'baseDesk',
  'overrideHome',
  'overrideDesk',
  'deliveryEnabled',
  'deskEnabled',
] as const satisfies readonly (keyof CommuneRateRow)[];

export const inheritingCommune = (codeOns: number, provinceCode: WilayaCode): CommuneRateRow => ({
  codeOns,
  provinceCode,
  baseHome: null,
  baseDesk: null,
  overrideHome: null,
  overrideDesk: null,
  deliveryEnabled: null,
  deskEnabled: null,
});

/** Whether `right` is stored and holds the same prices and switches as `left`. */
export const sameCommuneRow = (left: CommuneRateRow, right: CommuneRateRow | undefined): boolean =>
  right !== undefined && COMMUNE_FIELDS.every((field) => left[field] === right[field]);

/** Whether a commune row holds nothing: every price and switch inherits, so the row goes. */
export const isEmptyCommuneRow = (row: CommuneRateRow): boolean => COMMUNE_FIELDS.every((field) => row[field] === null);

export const isEmptyCommuneChange = ({ upserts, removals }: CommuneRowsChange): boolean =>
  upserts.length + removals.length === 0;
