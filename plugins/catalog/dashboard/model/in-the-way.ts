import {
  CATALOG_ERROR_CODES as C,
  type NewOptions,
  type OptionInTheWay,
  UNITS_IN_THE_WAY_KINDS,
  type UnitsInTheWay,
  type UnitsInTheWayKind,
  type Words,
} from '@cod/shared';
import { graphQlExtensionsOf } from './list-view';

export interface StockRefusal {
  readonly code: string;
  readonly inTheWay: readonly OptionInTheWay[];
  readonly newOptions?: NewOptions;
}

const REFUSED_FOR_STOCK: ReadonlySet<unknown> = new Set([C.OPTION_HAS_STOCK, C.PRODUCT_HAS_STOCK]);

export function stockRefusalOf(error: unknown): StockRefusal | null {
  const { code, inTheWay, newOptions } = graphQlExtensionsOf(error);
  if (typeof code !== 'string' || !REFUSED_FOR_STOCK.has(code) || !Array.isArray(inTheWay)) return null;
  const refusal = { code, inTheWay: inTheWay as readonly OptionInTheWay[] };
  return newOptions === undefined ? refusal : { ...refusal, newOptions: newOptions as NewOptions };
}

export interface Becoming {
  readonly variantId: string;
  readonly optionValues: readonly string[];
}

export interface BecomeQuestion {
  readonly old: readonly OptionInTheWay[];
  readonly combinations: NewOptions['combinations'];
  readonly saysNewStartAtZero: boolean;
}

/** What to ask after a refusal: what each old option is now, when there are enough new ones to choose from. */
export function becomeQuestionOf({ inTheWay: old, newOptions }: StockRefusal): BecomeQuestion | null {
  if (newOptions === undefined || newOptions.combinations.length < old.length) return null;
  const { combinations, areCounted } = newOptions;
  return { old, combinations, saysNewStartAtZero: areCounted && combinations.length > old.length };
}

/** `chosen` holds the place of a new combination per old option; null while one is missing. */
export function becomingOf(
  { old, combinations }: BecomeQuestion,
  chosen: ReadonlyMap<string, string>,
): readonly Becoming[] | null {
  const becoming = old.flatMap(({ variantId }) => {
    const optionValues = combinations[Number(chosen.get(variantId) ?? Number.NaN)];
    return optionValues === undefined ? [] : [{ variantId, optionValues }];
  });
  return becoming.length === old.length ? becoming : null;
}

const UNITS_IDS: Readonly<Record<UnitsInTheWayKind, string>> = {
  'on-shelf': 'catalog.units-on-shelf',
  damaged: 'catalog.units-damaged',
  held: 'catalog.units-held',
  'with-carrier': 'catalog.units-with-carrier',
};

const HAS_STOCK: Words = { id: 'catalog.units-untold' };

export const unitsWordsOf = (units: readonly UnitsInTheWay[]): readonly Words[] => {
  const told = units.flatMap(({ kind, count }) => (count === null ? [] : [{ id: UNITS_IDS[kind], values: { count } }]));
  return told.length === 0 ? [HAS_STOCK] : told;
};

export interface WhereUnitsAre {
  readonly labelId: string;
  readonly to: string;
  readonly search?: Readonly<Record<string, string>>;
}

const pagesOf = (productName: string): Readonly<Record<UnitsInTheWayKind, readonly WhereUnitsAre[]>> => {
  const stock = { labelId: 'catalog.open-stock', to: '/inventory', search: { q: productName } };
  return {
    'on-shelf': [stock],
    damaged: [stock],
    held: [{ labelId: 'catalog.open-orders', to: '/cod-orders' }],
    'with-carrier': [
      { labelId: 'catalog.open-shipments', to: '/tracking' },
      { labelId: 'catalog.open-missing', to: '/inventory/missing' },
    ],
  };
};

export function pagesToOpen(inTheWay: readonly OptionInTheWay[], productName: string): readonly WhereUnitsAre[] {
  const kinds = new Set(
    inTheWay.flatMap(({ units }) => units.flatMap(({ kind, count }) => (count === null ? [] : kind))),
  );
  const pages = pagesOf(productName);
  const open = UNITS_IN_THE_WAY_KINDS.filter((kind) => kinds.has(kind)).flatMap((kind) => pages[kind]);
  return open.filter(({ to }, index) => open.findIndex((page) => page.to === to) === index);
}
