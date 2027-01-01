import { type AcceptanceUnit, isolateName, returnedUnitIdOf } from '@cod/shared';
import { type I18nContext, useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { packedTextOf } from '../../../model/pack-text';
import { QuantityInput } from '../../../order-create/components/quantity-input';
import { type KeptGroup, keptGroupsOf } from '../../model/acceptance';
import type { Picks } from '../../model/line-picks';

interface KeptUnitsProps {
  readonly units: readonly AcceptanceUnit[];
  readonly kept: Picks;
  readonly disabled: boolean;
  readonly onChange: (kept: Picks) => void;
}

type I18n = I18nContext['i18n'];

const labelOf = (i18n: I18n, label: string | null): string => label ?? i18n._('order-ops.detail-item-removed');

function nameOf(i18n: I18n, unit: AcceptanceUnit, { isPack, packLabel, units }: KeptGroup): string {
  const name = labelOf(i18n, unit.label);
  if (!isPack) return name;
  const contents = packedTextOf(
    i18n,
    units.map(({ label, ordered }) => ({ label, quantity: ordered })),
  );
  return i18n._('order-ops.pick-name-in-pack', {
    ...{ name: isolateName(name), pack: isolateName(labelOf(i18n, packLabel)), contents },
  });
}

function UnitRow({
  unit,
  group,
  kept,
  disabled,
  onChange,
}: KeptUnitsProps & { unit: AcceptanceUnit; group: KeptGroup }) {
  const { i18n } = useLingui();
  const id = returnedUnitIdOf(unit);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium [overflow-wrap:anywhere]">
          <bdi>{labelOf(i18n, unit.label)}</bdi>
        </p>
        <p className="text-muted-foreground text-xs">
          {i18n._('order-ops.acceptance-ordered', { count: unit.ordered })}
        </p>
      </div>
      <QuantityInput
        name={nameOf(i18n, unit, group)}
        value={kept[id] ?? unit.kept}
        min={0}
        max={unit.ordered}
        disabled={disabled}
        onValue={(quantity) => {
          onChange({ ...kept, [id]: quantity });
        }}
      />
    </li>
  );
}

function Group({ group, ...props }: KeptUnitsProps & { readonly group: KeptGroup }): ReactNode {
  const { i18n } = useLingui();
  const rows = group.units.map((unit) => <UnitRow key={returnedUnitIdOf(unit)} {...props} unit={unit} group={group} />);
  if (!group.isPack) return rows;
  const label = labelOf(i18n, group.packLabel);
  return (
    <li className="py-2">
      <p className="text-sm font-medium [overflow-wrap:anywhere]">
        <bdi>{label}</bdi>
      </p>
      <ul aria-label={label} className="border-border border-s-2 ps-3">
        {rows}
      </ul>
    </li>
  );
}

export function KeptUnits(props: KeptUnitsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('order-ops.acceptance-kept-title')} className="divide-border divide-y">
      {keptGroupsOf(props.units).map((group) => (
        <Group key={group.itemId} {...props} group={group} />
      ))}
    </ul>
  );
}
