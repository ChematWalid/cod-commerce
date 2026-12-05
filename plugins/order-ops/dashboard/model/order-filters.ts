import { type OrderListQuery, orderListQuerySchema } from '@cod/shared';

/** A list field a filter chip stands for. */
type FilterField = keyof OrderListQuery;

/** One active filter as a removable chip: what it is called, what it is set to, and the fields removing it clears. */
export interface FilterChip {
  readonly id: string;
  readonly labelId: string;
  readonly value: string;
  readonly fields: readonly FilterField[];
}

/** Turns one value of a filter into text: a catalogue sentence or a looked-up name; the raw value when unknown. */
export type ValueNamer = (field: FilterField, value: string) => string;

interface FilterSpec {
  readonly id: string;
  readonly labelId: string;
  readonly fields: readonly FilterField[];
}

/**
 * The filters the "More filters" panel offers, in panel order. The date preset is the one filter always visible
 * in the toolbar and the search has its own box, so neither is a chip.
 */
const FILTER_SPECS: readonly FilterSpec[] = [
  { id: 'statuses', labelId: 'order-ops.filter-status', fields: ['statuses'] },
  { id: 'customStatusId', labelId: 'order-ops.filter-custom-status', fields: ['customStatusId'] },
  { id: 'wilayaCodes', labelId: 'order-ops.filter-wilaya', fields: ['wilayaCodes'] },
  { id: 'deliveryType', labelId: 'order-ops.filter-delivery', fields: ['deliveryType'] },
  { id: 'assignee', labelId: 'order-ops.filter-assignee', fields: ['assignee'] },
  { id: 'duplicates', labelId: 'order-ops.filter-duplicates', fields: ['duplicates'] },
  { id: 'productId', labelId: 'order-ops.filter-product', fields: ['productId'] },
  { id: 'offerId', labelId: 'order-ops.filter-offer', fields: ['offerId'] },
  { id: 'promoCode', labelId: 'order-ops.filter-promo-code', fields: ['promoCode'] },
  { id: 'hasDiscount', labelId: 'order-ops.filter-discount', fields: ['hasDiscount'] },
  { id: 'itemCount', labelId: 'order-ops.filter-item-count', fields: ['itemCountMin', 'itemCountMax'] },
];

const ITEM_RANGE_SEPARATOR = '–';

function itemCountText({ itemCountMin: min, itemCountMax: max }: OrderListQuery): string {
  if (min !== undefined && max !== undefined) return `${String(min)}${ITEM_RANGE_SEPARATOR}${String(max)}`;
  return min === undefined ? `≤${String(max)}` : `${String(min)}+`;
}

function valueTextOf(spec: FilterSpec, query: OrderListQuery, nameOf: ValueNamer): string | null {
  if (spec.id === 'itemCount') {
    return query.itemCountMin === undefined && query.itemCountMax === undefined ? null : itemCountText(query);
  }
  const [field] = spec.fields;
  const value = field === undefined ? undefined : query[field];
  if (field === undefined || value === undefined) return null;
  const values = Array.isArray(value) ? value.map(String) : [String(value)];
  return values.length === 0 ? null : values.map((entry) => nameOf(field, entry)).join(', ');
}

/** The active filters of `query` as chips, in panel order. `nameOf` words each value. */
export function filterChipsOf(query: OrderListQuery, nameOf: ValueNamer): readonly FilterChip[] {
  return FILTER_SPECS.flatMap((spec) => {
    const value = valueTextOf(spec, query, nameOf);
    return value === null ? [] : [{ id: spec.id, labelId: spec.labelId, value, fields: spec.fields }];
  });
}

/** The change that removes `chip`: each of its fields unset. */
export const removalOf = (chip: FilterChip): Partial<OrderListQuery> =>
  Object.fromEntries(chip.fields.map((field) => [field, undefined]));

/** How many panel filters narrow `query`, for the "More filters" button. */
export const activeFilterCount = (query: OrderListQuery): number => filterChipsOf(query, (_, value) => value).length;

/** A team member as the assignee filter lists them. */
export interface MemberOption {
  readonly administratorId: string | null;
  readonly name: string | null;
  readonly email: string;
}

/** An assignee choice: its filter value and its text (`labelId` for the built-ins, a member's name otherwise). */
export interface AssigneeOption {
  readonly value: string;
  readonly labelId: string | null;
  readonly name: string | null;
}

/**
 * Me and Unassigned, then each member who has signed in. Without a member list (an agent may not read the team,
 * minor 7) the two built-ins are all there is, and they still work.
 */
export function assigneeOptionsOf(members: readonly MemberOption[] | undefined): readonly AssigneeOption[] {
  const builtIn: readonly AssigneeOption[] = [
    { value: 'me', labelId: 'order-ops.assignee-me', name: null },
    { value: 'none', labelId: 'order-ops.assignee-none', name: null },
  ];
  const listed = (members ?? []).flatMap((member) =>
    member.administratorId === null
      ? []
      : [{ value: member.administratorId, labelId: null, name: member.name ?? member.email }],
  );
  return [...builtIn, ...listed];
}

/**
 * `value` read as the list field `field`, which brands ids and bounds the rest, or `undefined` for none or for a
 * value the list API would refuse. Option sources hand over plain text.
 */
export function listFieldOf<Field extends FilterField>(
  field: Field,
  value: string | undefined,
): OrderListQuery[Field] | undefined {
  if (value === undefined) return undefined;
  const parsed = orderListQuerySchema.safeParse({ [field]: value });
  return parsed.success ? parsed.data[field] : undefined;
}
