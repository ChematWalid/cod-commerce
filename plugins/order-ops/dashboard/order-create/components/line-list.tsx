import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { forwardRef, type ReactNode, useRef } from 'react';
import { ORDER_FORM_ADD_TEST_ID, ORDER_FORM_LINES_TEST_ID } from '../constants';
import { type LineDraft, lineKeyOf } from '../model/form';
import { Money } from '../../order-detail/components/atoms';
import { QuantityInput } from './quantity-input';

interface LineListProps {
  readonly lines: readonly LineDraft[];
  /** Variants the server says the store cannot sell today. */
  readonly unavailable: ReadonlySet<string>;
  /** The server's price of each line, when it listed them (an edit preview). */
  readonly lineTotals: ReadonlyMap<string, number>;
  /** True when the order's items can no longer change (a dispatched order, or the store is not ready). */
  readonly locked: boolean;
  readonly onChange: (lines: readonly LineDraft[]) => void;
  readonly onAdd: () => void;
}

function LineName({ line, unavailable }: { readonly line: LineDraft; readonly unavailable: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="min-w-0">
      <p className="font-medium break-words">
        {line.name === null ? i18n._('order-ops.detail-item-removed') : <bdi>{line.name}</bdi>}
        {unavailable && (
          <span className="text-destructive ms-2 text-xs font-normal">{i18n._('order-ops.form-line-unavailable')}</span>
        )}
      </p>
      {line.sku !== null && (
        <p className="text-muted-foreground text-xs">
          <LtrRun>{line.sku}</LtrRun>
        </p>
      )}
    </div>
  );
}

/** The line's price: the server's when it priced the cart, else the catalogue's price as a muted hint. */
function LinePrice({ line, total }: { readonly line: LineDraft; readonly total: number | undefined }): ReactNode {
  const { i18n } = useLingui();
  if (total !== undefined) {
    return (
      <span className="text-sm font-medium">
        <Money amount={total} />
      </span>
    );
  }
  if (line.listPrice === null) return null;
  return (
    <span className="text-muted-foreground text-xs">
      {i18n._('order-ops.form-line-list-price')} <Money amount={line.listPrice} />
    </span>
  );
}

interface RowProps extends Pick<LineListProps, 'locked'> {
  readonly line: LineDraft;
  readonly unavailable: boolean;
  readonly total: number | undefined;
  readonly onQuantity: (quantity: number) => void;
  readonly onRemove: () => void;
}

function LineRow({ line, unavailable, total, locked, onQuantity, onRemove }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const name = line.name ?? i18n._('order-ops.detail-item-removed');
  return (
    <li className="border-border grid gap-2 border-b py-3 last:border-b-0">
      <LineName line={line} unavailable={unavailable} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <QuantityInput name={name} value={line.quantity} disabled={locked} onValue={onQuantity} />
        <div className="flex items-center gap-2">
          <LinePrice line={line} total={total} />
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={locked}
            aria-label={i18n._('order-ops.form-line-remove-named', { name })}
            onClick={onRemove}
          >
            {i18n._('order-ops.form-line-remove')}
          </Button>
        </div>
      </div>
    </li>
  );
}

const AddButton = forwardRef<HTMLButtonElement, Pick<LineListProps, 'locked' | 'onAdd'>>(function AddButton(
  { locked, onAdd },
  ref,
) {
  const { i18n } = useLingui();
  return (
    <div>
      <Button
        ref={ref}
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={locked}
        data-testid={ORDER_FORM_ADD_TEST_ID}
        onClick={onAdd}
      >
        {i18n._('order-ops.form-add-products')}
      </Button>
    </div>
  );
});

/** The cart: each line with its quantity and removal, or the empty state with its one action. */
export function LineList({ lines, unavailable, lineTotals, locked, onChange, onAdd }: LineListProps): ReactNode {
  const { i18n } = useLingui();
  const addButton = useRef<HTMLButtonElement>(null);
  return (
    <div className="grid gap-3">
      {lines.length === 0 ? (
        <p className="text-muted-foreground text-sm text-pretty">{i18n._('order-ops.form-lines-empty')}</p>
      ) : (
        <ul data-testid={ORDER_FORM_LINES_TEST_ID} aria-label={i18n._('order-ops.form-lines-title')}>
          {lines.map((line) => (
            <LineRow
              key={lineKeyOf(line)}
              line={line}
              locked={locked}
              unavailable={unavailable.has(line.variantId)}
              total={lineTotals.get(lineKeyOf(line))}
              onQuantity={(quantity) => {
                onChange(lines.map((held) => (held === line ? { ...held, quantity } : held)));
              }}
              onRemove={() => {
                onChange(lines.filter((held) => held !== line));
                // The removed row's button is gone: keep the keyboard's place in the form.
                addButton.current?.focus();
              }}
            />
          ))}
        </ul>
      )}
      <AddButton ref={addButton} locked={locked} onAdd={onAdd} />
    </div>
  );
}
