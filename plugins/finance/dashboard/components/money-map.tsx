import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { MoneyMapView, WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { MONEY_MAP_TEST_ID } from '../constants';
import { useWords } from '../hooks/use-words';
import { useMoneyMap } from '../queries';
import { CARRIER_BALANCE, Day, Money, SignedMoney, WALLET_BALANCE } from './atoms';
import { Loaded, Section } from './list-states';
import { WalletName } from './wallet-name';

interface TileProps {
  readonly labelId: string;
  readonly note?: ReactNode;
  readonly isWide?: boolean;
  readonly children: ReactNode;
}

function Tile({ labelId, note, isWide = false, children }: TileProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div
      className={`bg-card grid content-start gap-1 rounded-lg border p-3 @xl:p-4 ${isWide ? 'col-span-2 @xl:col-span-1' : ''}`}
    >
      <dt className="text-muted-foreground text-xs @xl:text-sm">{i18n._(labelId)}</dt>
      <dd className="text-base font-semibold @xl:text-xl">{children}</dd>
      {note !== undefined && <dd className="text-muted-foreground text-xs">{note}</dd>}
    </div>
  );
}

function WalletTiles({ wallets }: { readonly wallets: readonly WalletView[] }): ReactNode {
  return (
    <Tile labelId="finance.in-wallets" isWide>
      <ul className="grid gap-1">
        {wallets
          .filter(({ isArchived }) => isArchived !== true)
          .map((wallet) => (
            <li key={wallet.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-sm font-normal">
                <WalletName wallet={wallet} />
              </span>
              <SignedMoney amount={wallet.balance ?? '0'} currency={wallet.currency} words={WALLET_BALANCE} />
            </li>
          ))}
      </ul>
    </Tile>
  );
}

function Tiles({ map }: { readonly map: MoneyMapView }): ReactNode {
  const { i18n } = useLingui();
  const { money } = useWords();
  const { atCarriers, onTheRoad, inStock, unitsWithoutPrice = 0, workingMoney, wallets, lastCollection } = map;
  const lastNote = lastCollection && (
    <>
      {i18n._('finance.last-collection', { amount: money(lastCollection.receivedAmount) })}{' '}
      <Day at={lastCollection.occurredAt} />
    </>
  );
  const unpriced =
    unitsWithoutPrice === 0 ? undefined : i18n._('finance.units-without-price', { count: unitsWithoutPrice });
  return (
    <dl data-testid={MONEY_MAP_TEST_ID} className="grid grid-cols-2 gap-2 @xl:gap-3 @5xl:grid-cols-5">
      {wallets !== undefined && <WalletTiles wallets={wallets} />}
      {atCarriers !== undefined && (
        <Tile labelId="finance.at-carriers" note={lastNote}>
          <SignedMoney amount={atCarriers} words={CARRIER_BALANCE} />
        </Tile>
      )}
      {onTheRoad !== undefined && (
        <Tile labelId="finance.on-the-road" note={i18n._('finance.on-the-road-note')}>
          <Money amount={onTheRoad} />
        </Tile>
      )}
      {inStock !== undefined && (
        <Tile labelId="finance.in-stock" note={unpriced}>
          <Money amount={inStock} />
        </Tile>
      )}
      {workingMoney !== undefined && (
        <Tile labelId="finance.working-money" note={i18n._('finance.working-money-note')}>
          <SignedMoney amount={workingMoney} words={WALLET_BALANCE} />
        </Tile>
      )}
    </dl>
  );
}

export function MoneyMap({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  return (
    <Section titleId="finance.money-now">
      <Loaded answer={useMoneyMap(scope)}>{(map) => <Tiles map={map} />}</Loaded>
    </Section>
  );
}
