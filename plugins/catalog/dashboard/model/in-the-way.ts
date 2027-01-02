import {
  CATALOG_ERROR_CODES as C,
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
}

const REFUSED_FOR_STOCK: ReadonlySet<unknown> = new Set([C.OPTION_HAS_STOCK, C.PRODUCT_HAS_STOCK]);

export function stockRefusalOf(error: unknown): StockRefusal | null {
  const { code, inTheWay } = graphQlExtensionsOf(error);
  if (typeof code !== 'string' || !REFUSED_FOR_STOCK.has(code) || !Array.isArray(inTheWay)) return null;
  return { code, inTheWay: inTheWay as readonly OptionInTheWay[] };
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
