import {
  type MoneyMapProps,
  useHeldPermissions,
  Day,
  Money,
  SignedMoney,
  Section,
  FigureTile,
} from '@cod/plugin-merchant-shell/shell-api';
import type { MoneyMapView, WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { MONEY_MAP_TEST_ID } from '../constants';
import { accessOf } from '../model/access';
import { useWords } from '../hooks/use-words';
import { useMoneyMap } from '../queries';
import { CARRIER_BALANCE, WALLET_BALANCE } from './atoms';
import { Loaded } from './list-states';
import { WalletName } from './wallet-name';

function WalletTiles({ wallets }: { readonly wallets: readonly WalletView[] }): ReactNode {
  return (
    <FigureTile labelId="finance.in-wallets" isWide>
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
    </FigureTile>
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
        <FigureTile labelId="finance.at-carriers" note={lastNote}>
          <SignedMoney amount={atCarriers} words={CARRIER_BALANCE} />
        </FigureTile>
      )}
      {onTheRoad !== undefined && (
        <FigureTile labelId="finance.on-the-road" note={i18n._('finance.on-the-road-note')}>
          <Money amount={onTheRoad} />
        </FigureTile>
      )}
      {inStock !== undefined && (
        <FigureTile labelId="finance.in-stock" note={unpriced}>
          <Money amount={inStock} />
        </FigureTile>
      )}
      {workingMoney !== undefined && (
        <FigureTile labelId="finance.working-money" note={i18n._('finance.working-money-note')}>
          <SignedMoney amount={workingMoney} words={WALLET_BALANCE} />
        </FigureTile>
      )}
    </dl>
  );
}

function ReadMoneyMap({ scope }: MoneyMapProps): ReactNode {
  return (
    <Section titleId="finance.money-now">
      <Loaded answer={useMoneyMap(scope)}>{(map) => <Tiles map={map} />}</Loaded>
    </Section>
  );
}

export function MoneyMap({ scope }: MoneyMapProps): ReactNode {
  const { seesMoneyMap } = accessOf(useHeldPermissions(scope));
  return seesMoneyMap ? <ReadMoneyMap scope={scope} /> : null;
}
