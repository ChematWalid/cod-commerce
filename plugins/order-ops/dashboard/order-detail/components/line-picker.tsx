import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { QuantityInput } from '../../order-create/components/quantity-input';
import type { PickLine, Picks } from '../model/line-picks';
import { Money } from './atoms';

interface LinePickerProps {
  readonly lines: readonly PickLine[];
  readonly picks: Picks;
  readonly disabled: boolean;
  /** Names the list for a screen reader. */
  readonly labelId: string;
  readonly onChange: (picks: Picks) => void;
}

interface PickFactsProps {
  readonly line: PickLine;
  readonly label: string;
  readonly pack: string | null;
}

function PickFacts({ line, label, pack }: PickFactsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium break-words">
        <bdi>{label}</bdi>
      </p>
      {pack !== null && (
        <p className="text-muted-foreground text-xs break-words">
          {i18n._('order-ops.pick-from-pack', { pack: isolateName(pack) })}
        </p>
      )}
      <p className="text-muted-foreground text-xs">
        {i18n._('order-ops.pick-max', { max: line.max })}
        {line.unitPrice !== null && (
          <>
            {' · '}
            <Money amount={line.unitPrice} />
          </>
        )}
      </p>
    </div>
  );
}

function PickRow({
  line,
  quantity,
  disabled,
  onQuantity,
}: {
  readonly line: PickLine;
  readonly quantity: number;
  readonly disabled: boolean;
  readonly onQuantity: (quantity: number) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const removed = i18n._('order-ops.detail-item-removed');
  const label = line.label ?? removed;
  const pack = line.pack === null ? null : (line.pack.label ?? removed);
  return (
    <li className="border-border flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3 last:border-b-0">
      <PickFacts line={line} label={label} pack={pack} />
      <QuantityInput
        name={
          pack === null
            ? label
            : i18n._('order-ops.pick-name-in-pack', { name: isolateName(label), pack: isolateName(pack) })
        }
        value={quantity}
        min={0}
        max={line.max}
        disabled={disabled}
        onValue={onQuantity}
      />
    </li>
  );
}

/** How many units of each line come back; used by the exchange form and "Goods are coming back". */
export function LinePicker({ lines, picks, disabled, labelId, onChange }: LinePickerProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._(labelId)}>
      {lines.map((line) => (
        <PickRow
          key={line.id}
          line={line}
          quantity={Math.min(picks[line.id] ?? 0, line.max)}
          disabled={disabled}
          onQuantity={(quantity) => {
            onChange({ ...picks, [line.id]: quantity });
          }}
        />
      ))}
    </ul>
  );
}
