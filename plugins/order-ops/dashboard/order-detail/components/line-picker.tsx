import { isolateName } from '@cod/shared';
import { type I18nContext, useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { QuantityInput } from '../../order-create/components/quantity-input';
import { packedTextOf } from '../../model/pack-text';
import type { PickLine, Picks } from '../model/line-picks';
import { Money } from './atoms';

interface LinePickerProps {
  readonly lines: readonly PickLine[];
  readonly picks: Picks;
  readonly disabled: boolean;
  readonly labelId: string;
  readonly onChange: (picks: Picks) => void;
}

type I18n = I18nContext['i18n'];

interface PackText {
  readonly isOneOfSeveral: boolean;
  readonly texts: Readonly<Record<'pack' | 'contents', string>>;
}

function packTextOf(i18n: I18n, { pack }: PickLine): PackText | null {
  if (pack === null) return null;
  return {
    isOneOfSeveral: pack.packs > 1,
    texts: {
      pack: isolateName(pack.label ?? i18n._('order-ops.detail-item-removed')),
      contents: packedTextOf(i18n, pack.contents),
    },
  };
}

const nameInPackOf = (i18n: I18n, label: string, { isOneOfSeveral, texts }: PackText): string =>
  i18n._(isOneOfSeveral ? 'order-ops.pick-name-in-packs' : 'order-ops.pick-name-in-pack', {
    ...texts,
    name: isolateName(label),
  });

interface PickFactsProps {
  readonly line: PickLine;
  readonly label: string;
  readonly pack: PackText | null;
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
          {i18n._(pack.isOneOfSeveral ? 'order-ops.pick-from-packs' : 'order-ops.pick-from-pack', pack.texts)}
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
  const label = line.label ?? i18n._('order-ops.detail-item-removed');
  const pack = packTextOf(i18n, line);
  return (
    <li className="border-border flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3 last:border-b-0">
      <PickFacts line={line} label={label} pack={pack} />
      <QuantityInput
        name={pack === null ? label : nameInPackOf(i18n, label, pack)}
        value={quantity}
        min={0}
        max={line.max}
        disabled={disabled}
        onValue={onQuantity}
      />
    </li>
  );
}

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
