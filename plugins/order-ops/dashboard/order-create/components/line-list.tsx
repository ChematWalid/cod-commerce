import { LtrRun, PackContents } from '@cod/plugin-merchant-shell/shell-api';
import { asksToChooseAgain, isolateName, type LineProblemReason } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode, RefObject } from 'react';
import { ORDER_FORM_ADD_TEST_ID, ORDER_FORM_LINES_TEST_ID } from '../constants';
import { packedTextOf } from '../../model/pack-text';
import { type LineDraft, lineKeyOf, packedGoodsOf } from '../model/form';
import { type LineProblems, lineProblemTextOf } from '../model/pricing';
import { Money } from '../../order-detail/components/atoms';
import { QuantityInput } from './quantity-input';

interface LineListProps {
  readonly addButton: RefObject<HTMLButtonElement | null>;
  readonly lines: readonly LineDraft[];
  readonly problems: LineProblems;
  readonly lineTotals: ReadonlyMap<string, number>;
  readonly locked: boolean;
  readonly onChange: (lines: readonly LineDraft[]) => void;
  readonly onAdd: () => void;
  readonly onChoosePack: (line: LineDraft) => void;
}

interface LineFactsProps {
  readonly line: LineDraft;
  readonly problems: readonly LineProblemReason[];
}

function LineFacts({ line, problems }: LineFactsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="min-w-0">
      <p className="font-medium break-words">
        {line.name === null ? i18n._('order-ops.detail-item-removed') : <bdi>{line.name}</bdi>}
      </p>
      {line.sku !== null && (
        <p className="text-muted-foreground text-xs">
          <LtrRun>{line.sku}</LtrRun>
        </p>
      )}
      <PackContents contents={packedGoodsOf(line)} packs={line.quantity} />
      <div role="status">
        {problems.map(lineProblemTextOf).map(({ id, max }) => (
          <p key={id} className="text-destructive text-sm text-pretty">
            {i18n._(id, { max })}
          </p>
        ))}
      </div>
    </div>
  );
}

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

interface RowProps extends LineFactsProps, Pick<LineListProps, 'locked'> {
  readonly total: number | undefined;
  readonly onQuantity: (quantity: number) => void;
  readonly onRemove: () => void;
  readonly onChoosePack: () => void;
}

const isPackToChoose = ({ line, problems }: LineFactsProps): boolean => line.isPack || problems.some(asksToChooseAgain);

function useLineName(line: LineDraft): string {
  const { i18n } = useLingui();
  const name = isolateName(line.name ?? i18n._('order-ops.detail-item-removed'));
  const goods = packedGoodsOf(line);
  if (goods.length === 0) return name;
  return i18n._(line.quantity > 1 ? 'order-ops.form-line-packs-name' : 'order-ops.form-line-pack-name', {
    name,
    contents: packedTextOf(i18n, goods),
  });
}

function RowActions({ locked, line, problems, onRemove, onChoosePack }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const name = useLineName(line);
  return (
    <>
      {isPackToChoose({ line, problems }) && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={locked}
          aria-label={i18n._('order-ops.form-line-choose-named', { name })}
          onClick={onChoosePack}
        >
          {i18n._('order-ops.form-line-choose')}
        </Button>
      )}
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
    </>
  );
}

function LineRow(props: RowProps): ReactNode {
  const { line, problems, total, locked, onQuantity } = props;
  const name = useLineName(line);
  return (
    <li className="border-border grid gap-2 border-b py-3 last:border-b-0">
      <LineFacts line={line} problems={problems} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <QuantityInput name={name} value={line.quantity} disabled={locked} onValue={onQuantity} />
        <div className="flex flex-wrap items-center gap-2">
          <LinePrice line={line} total={total} />
          <RowActions {...props} />
        </div>
      </div>
    </li>
  );
}

function AddButton({ addButton, locked, onAdd }: Pick<LineListProps, 'addButton' | 'locked' | 'onAdd'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div>
      <Button
        ref={addButton}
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
}

export function LineList(props: LineListProps): ReactNode {
  const { addButton, lines, problems, lineTotals, locked, onChange, onAdd, onChoosePack } = props;
  const { i18n } = useLingui();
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
              problems={problems.get(lineKeyOf(line)) ?? []}
              total={lineTotals.get(lineKeyOf(line))}
              onQuantity={(quantity) => {
                onChange(lines.map((held) => (held === line ? { ...held, quantity } : held)));
              }}
              onRemove={() => {
                onChange(lines.filter((held) => held !== line));
                addButton.current?.focus();
              }}
              onChoosePack={() => {
                onChoosePack(line);
              }}
            />
          ))}
        </ul>
      )}
      <AddButton addButton={addButton} locked={locked} onAdd={onAdd} />
    </div>
  );
}
