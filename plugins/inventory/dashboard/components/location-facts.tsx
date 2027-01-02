import { type LocationView, WILAYAS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { KIND_LABEL_IDS } from '../constants';
import { ItemName } from './atoms';

export function LocationName({ location }: { readonly location: LocationView }): ReactNode {
  const { i18n } = useLingui();
  const { name, address, isDefault, isOpen } = location;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{name}</ItemName>
      </span>
      {address !== null && (
        <span className="text-muted-foreground text-xs">
          <ItemName>{address}</ItemName>
        </span>
      )}
      {isDefault && <span className="text-xs">{i18n._('inventory.location-default')}</span>}
      {!isOpen && <span className="text-muted-foreground text-xs">{i18n._('inventory.location-closed')}</span>}
    </div>
  );
}

export function KindName({ location }: { readonly location: LocationView }): ReactNode {
  const { i18n } = useLingui();
  return i18n._(KIND_LABEL_IDS[location.kind]);
}

export function WilayaName({ location }: { readonly location: LocationView }): ReactNode {
  const { i18n } = useLingui();
  const wilaya = WILAYAS.find(({ code }) => code === location.wilayaCode);
  if (wilaya === undefined) return '—';
  return <ItemName>{wilaya.names?.[i18n.locale.startsWith('ar') ? 'ar' : 'fr'] ?? wilaya.code}</ItemName>;
}

export function Ships({ location }: { readonly location: LocationView }): ReactNode {
  const { i18n } = useLingui();
  return i18n._(location.isOpen && location.shipsFromHere ? 'inventory.yes' : 'inventory.no');
}
