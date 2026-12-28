import { LtrRun, PhoneDetails, ThumbnailPlaceholder } from '@cod/plugin-merchant-shell/shell-api';
import { formatDzdAmount } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useLocalFormat,
} from '@vendure/dashboard';
import type { ProductStatus } from '@cod/shared';
import type { ReactNode } from 'react';
import { EMPTY_VALUE, PRODUCT_ROW_TEST_ID, SOLD_OUT_BADGE_TEST_ID } from '../constants';
import type { CatalogProductRowDto } from '../dto';
import { STATUS_LABEL_IDS } from '../model/list-view';
import { soldOutBadgesOf } from '../model/sold-out-view';
import { RowActions, type RowCommand } from './row-actions';
import { SelectPageHead, SelectRowCell, type TableSelection } from './selection-cells';

/** Hidden on a phone, so the product, its status and the actions fit without a sideways scroll. */
const WIDE_ONLY = 'hidden md:table-cell';

const BADGE_OF_STATUS: Readonly<Record<ProductStatus, 'primary' | 'default' | 'outline'>> = {
  active: 'primary',
  hidden: 'default',
  draft: 'outline',
};

interface ProductTableProps {
  readonly products: readonly CatalogProductRowDto[];
  readonly previews: ReadonlyMap<string, string>;
  readonly held: ReadonlySet<string>;
  readonly onCommand: (command: RowCommand, product: CatalogProductRowDto) => void;
  readonly selection: TableSelection;
}

function ProductCell({
  product,
  previews,
}: { readonly product: CatalogProductRowDto } & Pick<ProductTableProps, 'previews'>) {
  const preview = product.featuredAsset === null ? undefined : previews.get(product.featuredAsset.id);
  return (
    <span className="flex items-center gap-3">
      {preview === undefined ? (
        <ThumbnailPlaceholder className="cod-catalog-thumb" />
      ) : (
        <img src={preview} alt="" className="cod-catalog-thumb object-cover" />
      )}
      <span className="grid min-w-0 gap-0.5">
        <span className="font-medium [overflow-wrap:anywhere]">{product.title}</span>
        <PhoneDetails>
          <PriceCell price={product.price} />
        </PhoneDetails>
      </span>
    </span>
  );
}

/** The status, then "Sold out" and "Orders stopped" when they apply (D2108). */
function StatusCell({ product }: { readonly product: CatalogProductRowDto }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="flex flex-wrap gap-1">
      <Badge variant={BADGE_OF_STATUS[product.status]}>{i18n._(STATUS_LABEL_IDS[product.status])}</Badge>
      {soldOutBadgesOf({ ...product.settings, soldOut: product.soldOut }).map((labelId) => (
        <Badge key={labelId} variant="destructive" data-testid={SOLD_OUT_BADGE_TEST_ID}>
          {i18n._(labelId)}
        </Badge>
      ))}
    </span>
  );
}

function PriceCell({ price }: { readonly price: number }): ReactNode {
  const { i18n } = useLingui();
  const language = i18n.locale.split(/[-_]/)[0] ?? i18n.locale;
  return <bdi>{formatDzdAmount(price, language)}</bdi>;
}

function HeaderRow({ selection }: Pick<ProductTableProps, 'selection'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      <SelectPageHead selection={selection} />
      <TableHead className="text-start">{i18n._('catalog.column-product')}</TableHead>
      <TableHead className="text-start">{i18n._('catalog.column-status')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('catalog.column-price')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('catalog.column-collections')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('catalog.column-created')}</TableHead>
      <TableHead className="text-end">
        <span className="sr-only">{i18n._('catalog.row-actions')}</span>
      </TableHead>
    </TableRow>
  );
}

function ProductRow({
  product,
  ...props
}: Omit<ProductTableProps, 'products'> & { readonly product: CatalogProductRowDto }) {
  const { formatDate } = useLocalFormat();
  const collections = product.collectionIds.length;
  return (
    <TableRow data-testid={PRODUCT_ROW_TEST_ID} data-product-id={product.id}>
      <SelectRowCell productId={product.id} title={product.title} selection={props.selection} />
      <TableCell className="whitespace-normal">
        <ProductCell product={product} previews={props.previews} />
      </TableCell>
      <TableCell>
        <StatusCell product={product} />
      </TableCell>
      <TableCell className={WIDE_ONLY}>
        <PriceCell price={product.price} />
      </TableCell>
      <TableCell className={WIDE_ONLY}>{collections === 0 ? EMPTY_VALUE : <LtrRun>{collections}</LtrRun>}</TableCell>
      <TableCell className={WIDE_ONLY}>{formatDate(product.createdAt, { dateStyle: 'medium' })}</TableCell>
      <TableCell className="text-end">
        <RowActions product={product} held={props.held} onCommand={props.onCommand} />
      </TableCell>
    </TableRow>
  );
}

/**
 * The products of the page: a checkbox, thumbnail and title, status, price, collections, creation date and the row's
 * actions. The ticked products go to the action bar's items (D2201).
 */
export function ProductTable({ products, ...props }: ProductTableProps): ReactNode {
  return (
    <Table>
      <TableHeader>
        <HeaderRow selection={props.selection} />
      </TableHeader>
      <TableBody>
        {products.map((product) => (
          <ProductRow key={product.id} product={product} {...props} />
        ))}
      </TableBody>
    </Table>
  );
}
