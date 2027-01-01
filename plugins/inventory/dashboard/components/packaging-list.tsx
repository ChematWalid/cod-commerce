import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import type { PackagingView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PACKAGING_TEST_ID } from '../constants';
import { Units } from './atoms';
import {
  type PackagingActing,
  PackagingActions,
  PackagingName,
  PackagingPrice,
  type PackagingProps,
} from './packaging-cells';

interface PackagingListProps extends PackagingActing {
  readonly packages: readonly PackagingView[];
}

const CELL = 'whitespace-normal align-top';
const COUNTS = [
  { count: 'available', labelId: 'inventory.packaging-available' },
  { count: 'transit', labelId: 'inventory.packaging-transit' },
  { count: 'delivered', labelId: 'inventory.packaging-delivered' },
  { count: 'damaged', labelId: 'inventory.packaging-damaged' },
] as const;
const PRICE_ID = 'inventory.packaging-price';

const isPriced = (packages: readonly PackagingView[]): boolean => packages.some(({ price }) => price !== undefined);
const canAct = ({ canEdit, canAdjust }: PackagingActing['rights']): boolean => canEdit || canAdjust;

interface PackagingRowProps extends PackagingProps, PackagingActing {
  readonly hasPrices: boolean;
  readonly hasActions: boolean;
}

function PackagingRow({ packaging, hasPrices, hasActions, ...acting }: PackagingRowProps): ReactNode {
  return (
    <TableRow data-testid={PACKAGING_TEST_ID}>
      <TableCell className={CELL}>
        <PackagingName packaging={packaging} />
      </TableCell>
      {COUNTS.map(({ count }) => (
        <TableCell key={count} className={`${CELL} text-end`}>
          <Units count={packaging[count]} />
        </TableCell>
      ))}
      {hasPrices && (
        <TableCell className={`${CELL} text-end`}>
          <PackagingPrice packaging={packaging} />
        </TableCell>
      )}
      {hasActions && (
        <TableCell className={`${CELL} text-end`}>
          <PackagingActions packaging={packaging} {...acting} />
        </TableCell>
      )}
    </TableRow>
  );
}

function PackagingTable({ packages, ...acting }: PackagingListProps): ReactNode {
  const { i18n } = useLingui();
  const hasPrices = isPriced(packages);
  const hasActions = canAct(acting.rights);
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._('inventory.packaging')}>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">{i18n._('inventory.packaging')}</TableHead>
            {[...COUNTS.map(({ labelId }) => labelId), ...(hasPrices ? [PRICE_ID] : [])].map((id) => (
              <TableHead key={id} className="text-end">
                {i18n._(id)}
              </TableHead>
            ))}
            {hasActions && <TableHead className="text-end">{i18n._('inventory.location-actions')}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {packages.map((packaging) => (
            <PackagingRow key={packaging.id} {...{ packaging, hasPrices, hasActions }} {...acting} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function PackagingCards({ packages, ...acting }: PackagingListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('inventory.packaging')} className="grid gap-3 @4xl:hidden">
      {packages.map((packaging) => (
        <li key={packaging.id} data-testid={PACKAGING_TEST_ID} className="bg-card grid gap-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <PackagingName packaging={packaging} />
            <PackagingActions packaging={packaging} {...acting} />
          </div>
          <dl className="grid grid-cols-2 gap-3">
            {COUNTS.map(({ count, labelId }) => (
              <Fact key={count} labelId={labelId}>
                <Units count={packaging[count]} />
              </Fact>
            ))}
            {packaging.price !== undefined && (
              <Fact labelId={PRICE_ID}>
                <PackagingPrice packaging={packaging} />
              </Fact>
            )}
          </dl>
        </li>
      ))}
    </ul>
  );
}

export function PackagingList(props: PackagingListProps): ReactNode {
  return (
    <>
      <PackagingTable {...props} />
      <PackagingCards {...props} />
    </>
  );
}
