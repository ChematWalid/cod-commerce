import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import type { LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { LOCATION_TEST_ID } from '../constants';
import { hasActions } from '../model/locations';
import { LocationActions, type LocationListProps } from './location-actions';
import { KindName, LocationName, Ships, WilayaName } from './location-facts';

const CELL = 'whitespace-normal align-top';
const HEAD_IDS = [
  'inventory.location-name',
  'inventory.location-kind',
  'inventory.location-wilaya',
  'inventory.location-ships',
];

function LocationRow(
  props: LocationListProps & { readonly location: LocationView; readonly acts: boolean },
): ReactNode {
  const { location, acts } = props;
  return (
    <TableRow data-testid={LOCATION_TEST_ID}>
      <TableCell className={CELL}>
        <LocationName location={location} />
      </TableCell>
      <TableCell className={CELL}>
        <KindName location={location} />
      </TableCell>
      <TableCell className={CELL}>
        <WilayaName location={location} />
      </TableCell>
      <TableCell className={CELL}>
        <Ships location={location} />
      </TableCell>
      {acts && (
        <TableCell className={`${CELL} text-end`}>
          <LocationActions {...props} />
        </TableCell>
      )}
    </TableRow>
  );
}

function LocationsTable(props: LocationListProps): ReactNode {
  const { i18n } = useLingui();
  const acts = hasActions(props.locations, props.rights);
  return (
    <div className="hidden @3xl:block">
      <Table aria-label={i18n._('inventory.locations')}>
        <TableHeader>
          <TableRow>
            {HEAD_IDS.map((id) => (
              <TableHead key={id} className="text-start">
                {i18n._(id)}
              </TableHead>
            ))}
            {acts && <TableHead className="text-end">{i18n._('inventory.location-actions')}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {props.locations.map((location) => (
            <LocationRow key={location.id} {...props} location={location} acts={acts} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function LocationCards(props: LocationListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('inventory.locations')} className="grid gap-3 @3xl:hidden">
      {props.locations.map((location) => (
        <li key={location.id} data-testid={LOCATION_TEST_ID} className="bg-card grid gap-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <LocationName location={location} />
            <LocationActions {...props} location={location} />
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <Fact labelId="inventory.location-kind">
              <KindName location={location} />
            </Fact>
            <Fact labelId="inventory.location-wilaya">
              <WilayaName location={location} />
            </Fact>
            <Fact labelId="inventory.location-ships">
              <Ships location={location} />
            </Fact>
          </dl>
        </li>
      ))}
    </ul>
  );
}

export function LocationsList(props: LocationListProps): ReactNode {
  return (
    <>
      <LocationsTable {...props} />
      <LocationCards {...props} />
    </>
  );
}
