import { LtrRun, PackContents, PhoneDetails, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { cartLineKeyOf, formatDzdAmount, isolateLtr, isolateName, type OrderStockLine } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDER_ITEMS_TEST_ID } from '../constants';
import type { OrderDetailItemDto, OrderDetailPackedItemDto } from '../dto';
import { useOrderStock } from '../queries';
import { Count, Money } from './atoms';
import { LineStock, StockReadState } from './line-stock';

/** Hidden on a phone, where the unit price moves under the product's name. */
const WIDE_ONLY = 'hidden md:table-cell';

/** The catalogue id of a free or add-on line's tag; a plain cart line has none. */
const KIND_TAG_IDS: Readonly<Record<string, string>> = {
  gift: 'order-ops.detail-item-gift',
  addon: 'order-ops.detail-item-addon',
};

function UnitPrice({ item }: { readonly item: OrderDetailItemDto }): ReactNode {
  const discounted = item.originalUnitPrice !== null && item.originalUnitPrice > item.unitPrice;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <Money amount={item.unitPrice} />
      {discounted && (
        <span className="text-muted-foreground text-xs line-through">
          <Money amount={item.originalUnitPrice} />
        </span>
      )}
    </span>
  );
}

function RefusedUnits({ quantity }: { readonly quantity: number | null | undefined }): ReactNode {
  const { i18n } = useLingui();
  if (!quantity) return null;
  return <p className="text-sm font-medium">{i18n._('order-ops.item-refused', { count: quantity })}</p>;
}

type StockOf = (variantId: string) => OrderStockLine | undefined;

interface PackedFactsProps {
  readonly packed: OrderDetailPackedItemDto;
  readonly packs: number;
  readonly stockOf: StockOf;
}

function PackedFacts({ packed, packs, stockOf }: PackedFactsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="text-muted-foreground">
      {packed.sku !== null && (
        <p>
          <LtrRun>{packed.sku}</LtrRun>
        </p>
      )}
      <p>
        {i18n._(packs > 1 ? 'order-ops.pack-share-of-all' : 'order-ops.pack-share', {
          packs: isolateLtr(packs),
          amount: isolateName(formatDzdAmount(packed.shareTotal, i18n.locale)),
        })}
      </p>
      <RefusedUnits quantity={packed.refusedQuantity} />
      <LineStock line={stockOf(packed.variantId)} />
    </div>
  );
}

interface ItemRowProps {
  readonly item: OrderDetailItemDto;
  readonly stockOf: StockOf;
}

function ItemName({ item }: Pick<ItemRowProps, 'item'>): ReactNode {
  const { i18n } = useLingui();
  const tagId = Object.hasOwn(KIND_TAG_IDS, item.kind) ? KIND_TAG_IDS[item.kind] : undefined;
  return (
    <>
      <p>
        <span className="font-medium">
          {item.name === null ? i18n._('order-ops.detail-item-removed') : <bdi>{item.name}</bdi>}
        </span>
        {tagId !== undefined && (
          <span className="border-border text-muted-foreground ms-2 rounded-full border px-2 text-xs">
            {i18n._(tagId)}
          </span>
        )}
      </p>
      {item.sku !== null && (
        <p className="text-muted-foreground text-xs">
          <LtrRun>{item.sku}</LtrRun>
        </p>
      )}
    </>
  );
}

function ItemRow({ item, stockOf }: ItemRowProps): ReactNode {
  return (
    <TableRow>
      <TableCell className="break-words whitespace-normal">
        <ItemName item={item} />
        <RefusedUnits quantity={item.refusedQuantity} />
        <LineStock line={stockOf(item.variantId)} />
        <PackContents
          contents={item.components.map((packed) => ({ ...packed, label: packed.name }))}
          packs={item.quantity}
          factsOf={(packed) => <PackedFacts packed={packed} packs={item.quantity} stockOf={stockOf} />}
        />
        <PhoneDetails>
          <UnitPrice item={item} />
        </PhoneDetails>
      </TableCell>
      <TableCell className="text-end">
        <Count value={item.quantity} />
      </TableCell>
      <TableCell className={`${WIDE_ONLY} text-end`}>
        <UnitPrice item={item} />
      </TableCell>
      <TableCell className="text-end font-medium">
        <Money amount={item.lineTotal} />
      </TableCell>
    </TableRow>
  );
}

interface ItemsCardProps {
  readonly items: readonly OrderDetailItemDto[];
  readonly orderId: string;
  readonly scope: StoreScope | null;
}

/** The order's lines at the prices it was placed at; the table scrolls inside its card on a phone, never the page. */
export function ItemsCard({ items, orderId, scope }: ItemsCardProps): ReactNode {
  const { i18n } = useLingui();
  const stock = useOrderStock(scope, orderId);
  const stockOf: StockOf = (variantId) => stock.data?.lines.find((line) => line.variantId === variantId);
  return (
    <div className="overflow-x-auto">
      <Table aria-label={i18n._('order-ops.detail-items-title')} data-testid={ORDER_ITEMS_TEST_ID}>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">{i18n._('order-ops.detail-column-product')}</TableHead>
            <TableHead className="text-end">{i18n._('order-ops.detail-column-quantity')}</TableHead>
            <TableHead className={`${WIDE_ONLY} text-end`}>{i18n._('order-ops.detail-column-unit-price')}</TableHead>
            <TableHead className="text-end">{i18n._('order-ops.detail-column-total')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <ItemRow key={`${cartLineKeyOf(item)}-${item.kind}`} item={item} stockOf={stockOf} />
          ))}
        </TableBody>
      </Table>
      <StockReadState stock={stock} />
    </div>
  );
}
