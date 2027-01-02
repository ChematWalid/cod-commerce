import { ActionButton } from '@cod/plugin-merchant-shell/shell-api';
import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { CarrierCashView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import type { Access } from '../model/access';
import { payChargesOf, returnFeeOf } from '../model/charge-entries';
import type { EntrySpec } from '../model/entry';
import { useCarrierCash, useFinanceSettings } from '../queries';
import { Money } from './atoms';
import { type CarrierJob, CarrierList } from './carrier-list';
import { ChargeList } from './charge-list';
import { CollectionDialog } from './collection-dialog';
import { EntryDialog } from './entry-dialog';
import { Loaded, NothingHere, Section } from './list-states';
import { OpeningDialog } from './opening-dialog';
import { PayoutList } from './payout-list';
import type { TabProps } from './tab-props';

type Opened =
  | { readonly kind: 'collect' | 'open'; readonly carrierId: string }
  | { readonly kind: 'entry'; readonly spec: EntrySpec };

interface ReturnFeeProps {
  readonly scope: StoreScope | null;
  readonly access: Access;
  readonly onOpen: (spec: EntrySpec) => void;
}

function ReturnFee({ scope, access, onOpen }: ReturnFeeProps): ReactNode {
  const { i18n } = useLingui();
  const title = i18n._('finance.return-fee');
  return (
    <Section titleId="finance.return-fee">
      <Loaded answer={useFinanceSettings(scope)}>
        {({ returnFee }) => (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold">
              <Money amount={returnFee} />
            </span>
            {access.editsSettings && (
              <ActionButton
                labelId="finance.change"
                of={title}
                onPress={() => {
                  onOpen(returnFeeOf(returnFee));
                }}
              />
            )}
            <p className="text-muted-foreground w-full">{i18n._('finance.return-fee-body')}</p>
          </div>
        )}
      </Loaded>
    </Section>
  );
}

interface DialogsProps {
  readonly scope: StoreScope | null;
  readonly opened: Opened;
  readonly carriers: readonly CarrierCashView[];
  readonly onClose: () => void;
}

function Dialogs({ scope, opened, carriers, onClose }: DialogsProps): ReactNode {
  if (opened.kind === 'entry') return <EntryDialog scope={scope} spec={opened.spec} onClose={onClose} />;
  const carrier = carriers.find(({ carrierAccountId }) => carrierAccountId === opened.carrierId);
  if (carrier === undefined) return null;
  const Dialog = opened.kind === 'collect' ? CollectionDialog : OpeningDialog;
  return <Dialog scope={scope} carrier={carrier} onClose={onClose} />;
}

function useOpened() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const openSpec = (spec: EntrySpec): void => {
    setOpened({ kind: 'entry', spec });
  };
  const openJob = (job: CarrierJob, carrier: CarrierCashView): void => {
    if (job === 'pay') openSpec(payChargesOf(carrier));
    else setOpened({ kind: job, carrierId: carrier.carrierAccountId });
  };
  const close = (): void => {
    setOpened(null);
  };
  return { opened, openSpec, openJob, close };
}

function Carriers({ carriers, ...props }: TabProps & { readonly carriers: readonly CarrierCashView[] }): ReactNode {
  const { scope, access, search, change } = props;
  const { opened, openSpec, openJob, close } = useOpened();
  const byId = (id: string | undefined) => carriers.find(({ carrierAccountId }) => carrierAccountId === id);
  const shown = byId(search.carrier);
  const shownId = shown?.carrierAccountId;
  const show = (carrier: string | undefined): void => {
    change({ carrier });
  };
  return (
    <>
      <Section titleId="finance.tab-carrier-cash">
        {carriers.length === 0 && <NothingHere titleId="finance.carriers-empty" />}
        {carriers.length > 0 && <CarrierList {...{ carriers, access }} shown={shownId} onShow={show} onJob={openJob} />}
      </Section>
      {shown !== undefined && (
        <ChargeList key={shownId} {...{ scope, access, change }} carrier={shown} onOpen={openSpec} />
      )}
      <PayoutList scope={scope} access={access} nameOf={(id) => byId(id)?.name} onOpen={openSpec} />
      <ReturnFee scope={scope} access={access} onOpen={openSpec} />
      {opened !== null && <Dialogs {...{ scope, opened, carriers }} onClose={close} />}
    </>
  );
}

export function CarrierTab(props: TabProps): ReactNode {
  return (
    <Loaded answer={useCarrierCash(props.scope)}>
      {({ carriers }) => <Carriers {...props} carriers={carriers} />}
    </Loaded>
  );
}
