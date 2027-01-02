import type { DeliveryFeeCsvChange, DeliveryFeeCsvIssue, WilayaCode } from '@cod/shared';
import { sameCommuneRow } from '../commune-rows';
import { InvalidPricingCsvFileError } from '../errors';
import type { CommuneRateRow, FeeGroupRecord, WilayaRateRow } from '../fee-group';
import { mergeCommuneRow } from '../override-rules';
import type { CommuneRowsChange } from '../ports/fee-group-repository.port';
import { type CsvColumns, csvColumnsOf, isBlankCsvRecord } from './csv-header';
import { type CsvCommuneRow, readCsvRow, type CsvRowContext, type CsvWilayaRow } from './csv-row';
import { communeValuesOf, wilayaValuesOf } from './csv-values';

/** What an import is planned against: the group as stored and the wilaya of each commune in geo's town directory. */
export interface CsvImportContext {
  readonly group: FeeGroupRecord;
  readonly provinceOfTown: ReadonlyMap<number, WilayaCode>;
}

/**
 * What an import of a pricing CSV would do (D3142): the data rows read, the rows it changes with their effective
 * values before and after, the refused rows, and the writes (changed wilaya rows; commune upserts and removals).
 */
export interface CsvImportPlan {
  readonly rows: number;
  readonly changes: readonly DeliveryFeeCsvChange[];
  readonly issues: readonly DeliveryFeeCsvIssue[];
  readonly wilayaRows: readonly WilayaRateRow[];
  readonly communeChange: CommuneRowsChange;
}

interface PlannedChange {
  readonly row: number;
  readonly change: DeliveryFeeCsvChange;
}

interface NumberedRow<T extends CsvWilayaRow | CsvCommuneRow = CsvWilayaRow | CsvCommuneRow> {
  readonly number: number;
  readonly row: T;
}

interface PlanDraft {
  readonly changes: PlannedChange[];
  readonly wilayaRows: Map<WilayaCode, WilayaRateRow>;
  readonly upserts: CommuneRateRow[];
  readonly removals: number[];
}

const FIRST_DATA_ROW = 2;
/** What a wilaya row of the file writes; bases are carrier data and are never written by an import (D3107). */
const WILAYA_WRITTEN_FIELDS = [
  'overrideHome',
  'overrideDesk',
  'deliveryEnabled',
  'deskEnabled',
] as const satisfies readonly (keyof WilayaRateRow)[];

const setUnlessShown = (typed: number | null, shown: number | null, set: number | null): number | null =>
  typed === shown ? set : typed;

function planWilaya(draft: PlanDraft, { number, row }: NumberedRow<CsvWilayaRow>, stored: WilayaRateRow): void {
  const { provinceCode, values } = row;
  const before = wilayaValuesOf(stored);
  const next: WilayaRateRow = {
    ...stored,
    overrideHome: setUnlessShown(values.homePrice, before.homePrice, stored.overrideHome),
    overrideDesk: setUnlessShown(values.deskPrice, before.deskPrice, stored.overrideDesk),
    deliveryEnabled: values.deliveryEnabled,
    deskEnabled: values.deskEnabled,
  };
  if (WILAYA_WRITTEN_FIELDS.every((field) => next[field] === stored[field])) return;
  draft.wilayaRows.set(provinceCode, next);
  const change = { level: 'wilaya' as const, provinceCode, codeOns: null, before, after: wilayaValuesOf(next) };
  draft.changes.push({ row: number, change });
}

function planCommune(
  draft: PlanDraft,
  { number, row: { provinceCode, codeOns, values } }: NumberedRow<CsvCommuneRow>,
  wilaya: WilayaRateRow | null,
  stored: CommuneRateRow | undefined,
): void {
  const wilayaAfter = draft.wilayaRows.get(provinceCode) ?? wilaya;
  const shown = stored === undefined ? null : communeValuesOf(stored, wilayaAfter);
  const merged = mergeCommuneRow(stored, provinceCode, {
    codeOns,
    ...values,
    homePrice: setUnlessShown(values.homePrice, shown?.homePrice ?? null, stored?.overrideHome ?? null),
    deskPrice: setUnlessShown(values.deskPrice, shown?.deskPrice ?? null, stored?.overrideDesk ?? null),
  });
  const isUnchanged = merged === null ? stored === undefined : sameCommuneRow(merged, stored);
  if (isUnchanged) return;
  if (merged === null) draft.removals.push(codeOns);
  else draft.upserts.push(merged);
  const before = stored === undefined ? null : communeValuesOf(stored, wilaya);
  const after = merged === null ? null : communeValuesOf(merged, wilayaAfter);
  draft.changes.push({ row: number, change: { level: 'commune', provinceCode, codeOns, before, after } });
}

const keyOf = (row: CsvWilayaRow | CsvCommuneRow): string =>
  row.level === 'wilaya' ? `wilaya:${row.provinceCode}` : `commune:${String(row.codeOns)}`;

const duplicateIssueOf = ({ number, row }: NumberedRow): DeliveryFeeCsvIssue => ({
  row: number,
  column: row.level === 'wilaya' ? 'provinceCode' : 'codeOns',
  issue: 'duplicate-key',
});

function readRows(
  data: readonly (readonly string[])[],
  columns: CsvColumns,
  context: CsvRowContext,
): { readonly count: number; readonly rows: NumberedRow[]; readonly issues: DeliveryFeeCsvIssue[] } {
  const rows: NumberedRow[] = [];
  const issues: DeliveryFeeCsvIssue[] = [];
  const seen = new Set<string>();
  let count = 0;
  data.forEach((record, index) => {
    if (isBlankCsvRecord(record)) return;
    count += 1;
    const number = index + FIRST_DATA_ROW;
    const reading = readCsvRow(record, columns, context);
    if (!reading.ok) {
      issues.push({ row: number, column: reading.column, issue: reading.issue });
      return;
    }
    const numbered = { number, row: reading.row };
    if (seen.has(keyOf(reading.row))) issues.push(duplicateIssueOf(numbered));
    else rows.push(numbered);
    seen.add(keyOf(reading.row));
  });
  return { count, rows, issues };
}

const isWilayaRow = (numbered: NumberedRow): numbered is NumberedRow<CsvWilayaRow> => numbered.row.level === 'wilaya';
const isCommuneRow = (numbered: NumberedRow): numbered is NumberedRow<CsvCommuneRow> =>
  numbered.row.level === 'commune';

function draftOf(rows: readonly NumberedRow[], group: FeeGroupRecord): PlanDraft {
  const draft: PlanDraft = { changes: [], wilayaRows: new Map(), upserts: [], removals: [] };
  const wilayas = new Map(group.rates.map((rate) => [rate.provinceCode, rate]));
  const communes = new Map(group.communeRates.map((rate) => [rate.codeOns, rate]));
  for (const numbered of rows.filter(isWilayaRow)) {
    const stored = wilayas.get(numbered.row.provinceCode);
    if (stored !== undefined) planWilaya(draft, numbered, stored);
  }
  for (const numbered of rows.filter(isCommuneRow)) {
    const { provinceCode, codeOns } = numbered.row;
    planCommune(draft, numbered, wilayas.get(provinceCode) ?? null, communes.get(codeOns));
  }
  return draft;
}

/**
 * Plans the import of a pricing CSV's records (the header first) into `context.group`, writing nothing (D3142). It
 * merges: a wilaya or commune the file does not name stays as it is.
 *
 * @throws {InvalidPricingCsvFileError} when there is no header, or a column is missing or named twice.
 */
export function planCsvImport(records: readonly (readonly string[])[], context: CsvImportContext): CsvImportPlan {
  const [header, ...data] = records;
  const columns = header === undefined ? undefined : csvColumnsOf(header);
  if (columns === undefined) throw new InvalidPricingCsvFileError();
  const rowContext: CsvRowContext = {
    heldProvinces: new Set(context.group.rates.map((rate) => rate.provinceCode)),
    provinceOfTown: context.provinceOfTown,
  };
  const { count, rows, issues } = readRows(data, columns, rowContext);
  const { changes, wilayaRows, upserts, removals } = draftOf(rows, context.group);
  return {
    rows: count,
    changes: [...changes].sort((left, right) => left.row - right.row).map(({ change }) => change),
    issues,
    wilayaRows: [...wilayaRows.values()],
    communeChange: { upserts, removals },
  };
}
