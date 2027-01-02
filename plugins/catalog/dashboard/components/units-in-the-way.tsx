import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { OptionInTheWay } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { pagesToOpen, unitsWordsOf } from '../model/in-the-way';

export function UnitsOf({ option: { name, units } }: { readonly option: OptionInTheWay }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1">
      <span className="font-medium">
        <bdi>{name}</bdi>
      </span>
      <ul className="text-muted-foreground grid gap-1 text-sm">
        {unitsWordsOf(units).map(({ id, values }) => (
          <li key={id}>{i18n._(id, values)}</li>
        ))}
      </ul>
    </div>
  );
}

interface UnitPagesProps {
  readonly inTheWay: readonly OptionInTheWay[];
  readonly productName: string;
}

export function UnitPages({ inTheWay, productName }: UnitPagesProps): ReactNode {
  const { i18n } = useLingui();
  const pages = pagesToOpen(inTheWay, productName);
  if (pages.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {pages.map(({ labelId, to, search }) => (
        <TapButton key={to} variant="outline" render={<Link to={to} search={search ?? {}} />}>
          {i18n._(labelId)}
        </TapButton>
      ))}
    </div>
  );
}
