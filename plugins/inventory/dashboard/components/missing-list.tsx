import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import type { MissingUnitsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { MISSING_TEST_ID } from '../constants';
import { showsSettling, showsValues } from '../model/missing-view';
import { Units } from './atoms';
import {
  type MissingActions,
  MissingDelivery,
  MissingItem,
  type MissingProps,
  MissingSince,
  MissingValue,
  SettleAction,
} from './missing-cells';

interface MissingListProps {
  readonly items: readonly MissingUnitsView[];
  readonly actions: MissingActions;
}

const CELL = 'whitespace-normal align-top';
const NUMBER = `${CELL} text-end`;

interface MissingRowProps extends MissingProps {
  readonly hasValues: boolean;
  readonly hasActions: boolean;
  readonly actions: MissingActions;
}

function MissingRow({ item, hasValues, hasActions, actions }: MissingRowProps): ReactNode {
  return (
    <TableRow data-testid={MISSING_TEST_ID}>
      <TableCell className={CELL}>
        <MissingItem item={item} storeName={actions.storeNameOf(item.storeId)} />
      </TableCell>
      <TableCell className={NUMBER}>
        <Units count={item.units} />
      </TableCell>
      <TableCell className={CELL}>
        <MissingSince item={item} />
      </TableCell>
      <TableCell className={CELL}>
        <MissingDelivery item={item} />
      </TableCell>
      {hasValues && (
        <TableCell className={NUMBER}>
          <MissingValue item={item} />
        </TableCell>
      )}
      {hasActions && (
        <TableCell className={NUMBER}>
          <SettleAction item={item} actions={actions} />
        </TableCell>
      )}
    </TableRow>
  );
}

function MissingTable({ items, actions }: MissingListProps): ReactNode {
  const { i18n } = useLingui();
  const hasValues = showsValues(items);
  const hasActions = showsSettling(items, actions.reach);
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._('inventory.missing')}>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">{i18n._('inventory.col-product')}</TableHead>
            <TableHead className="text-end">{i18n._('inventory.units')}</TableHead>
            <TableHead className="text-start">{i18n._('inventory.col-missing-for')}</TableHead>
            <TableHead className="text-start">{i18n._('inventory.col-delivery')}</TableHead>
            {hasValues && <TableHead className="text-end">{i18n._('inventory.col-value')}</TableHead>}
            {hasActions && (
              <TableHead className="text-end">
                <span className="sr-only">{i18n._('inventory.col-actions')}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <MissingRow key={item.id} {...{ item, hasValues, hasActions, actions }} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function MissingCard({ item, actions }: Omit<MissingRowProps, 'hasValues' | 'hasActions'>): ReactNode {
  return (
    <li data-testid={MISSING_TEST_ID} className="bg-card grid gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <MissingItem item={item} storeName={actions.storeNameOf(item.storeId)} />
        </div>
        <SettleAction item={item} actions={actions} />
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <Fact labelId="inventory.units">
          <Units count={item.units} />
        </Fact>
        <Fact labelId="inventory.col-missing-for">
          <MissingSince item={item} />
        </Fact>
        <Fact labelId="inventory.col-delivery">
          <MissingDelivery item={item} />
        </Fact>
        {item.value !== undefined && (
          <Fact labelId="inventory.col-value">
            <MissingValue item={item} />
          </Fact>
        )}
      </dl>
    </li>
  );
}

export function MissingList({ items, actions }: MissingListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <MissingTable items={items} actions={actions} />
      <ul aria-label={i18n._('inventory.missing')} className="grid gap-3 @4xl:hidden">
        {items.map((item) => (
          <MissingCard key={item.id} item={item} actions={actions} />
        ))}
      </ul>
    </>
  );
}
