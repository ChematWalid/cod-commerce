import { type CarriersTabProps, ConfirmDeleteDialog } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_ROUTES, type CarrierAccountDetails } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { AccountDialog } from '../components/account-dialog';
import { AccountList } from '../components/account-list';
import { RatesDialog } from '../components/rates-dialog';
import { LoadError, LoadingRows } from '../components/states';
import { ADD_ACCOUNT_TEST_ID, CONNECT_KEY } from '../constants';
import type { AccountAction } from '../model/list-view';
import { useCarrierAccounts, useCarrierCatalogue, useCarrierWrite } from '../queries';

/** What is open above the list. */
type Open =
  | { readonly kind: 'add' }
  | { readonly kind: Exclude<AccountAction, 'sync'>; readonly account: CarrierAccountDetails }
  | null;

const DELETE_MESSAGE_IDS = {
  title: 'carriers.delete-title',
  body: 'carriers.delete-body',
  cancel: 'carriers.cancel',
  confirm: 'carriers.action-delete',
};

interface DialogsProps {
  readonly scope: CarriersTabProps['scope'];
  readonly catalogue: ReturnType<typeof useCarrierCatalogue>['data'];
  readonly open: Open;
  readonly onClose: () => void;
}

function DeleteDialog({ scope, open, onClose }: DialogsProps): ReactNode {
  const remove = useCarrierWrite(scope);
  return (
    <ConfirmDeleteDialog
      item={open?.kind === 'delete' ? open.account : null}
      nameOf={(account) => account.name}
      messageIds={DELETE_MESSAGE_IDS}
      pending={remove.isPending}
      onConfirm={(account) => {
        const path = CARRIER_ROUTES.account.replace(':id', account.id);
        remove.mutate({ path, method: 'DELETE', done: { id: 'carriers.toast-deleted' } }, { onSettled: onClose });
      }}
      onClose={onClose}
    />
  );
}

function Dialogs(props: DialogsProps): ReactNode {
  const { scope, catalogue, open, onClose } = props;
  return (
    <>
      {catalogue !== undefined && (open?.kind === 'add' || open?.kind === 'edit') && (
        <AccountDialog
          scope={scope}
          catalogue={catalogue}
          account={open.kind === 'edit' ? open.account : null}
          onClose={onClose}
        />
      )}
      {open?.kind === 'rates' && <RatesDialog scope={scope} account={open.account} onClose={onClose} />}
      <DeleteDialog {...props} />
    </>
  );
}

function ListBody({ scope, held, onOpen }: CarriersTabProps & { readonly onOpen: (open: Open) => void }): ReactNode {
  const { i18n } = useLingui();
  const accounts = useCarrierAccounts(scope);
  const catalogue = useCarrierCatalogue(scope);
  const sync = useCarrierWrite(scope);
  if (accounts.isError) return <LoadError error={accounts.error} onRetry={() => void accounts.refetch()} />;
  if (catalogue.isError) return <LoadError error={catalogue.error} onRetry={() => void catalogue.refetch()} />;
  if (accounts.data === undefined || catalogue.data === undefined) return <LoadingRows />;
  if (accounts.data.length === 0) {
    return (
      <p className="text-muted-foreground py-8 text-center text-sm">
        {i18n._(held.has(CONNECT_KEY) ? 'carriers.empty' : 'carriers.empty-readonly')}
      </p>
    );
  }
  return (
    <AccountList
      accounts={accounts.data}
      catalogue={catalogue.data}
      held={held}
      onAction={(kind, account) => {
        if (kind !== 'sync') {
          onOpen({ kind, account });
          return;
        }
        const path = CARRIER_ROUTES.priceSync.replace(':id', account.id);
        sync.mutate({ path, method: 'POST', done: { id: 'carriers.toast-sync-asked' } });
      }}
    />
  );
}

/** The Carriers tab of Delivery & shipping: the connected accounts and how to add, edit and remove them. */
export function CarriersTab({ scope, held }: CarriersTabProps): ReactNode {
  const { i18n } = useLingui();
  const catalogue = useCarrierCatalogue(scope);
  const [open, setOpen] = useState<Open>(null);
  return (
    <div className="grid gap-4">
      {held.has(CONNECT_KEY) && (
        <Button
          data-testid={ADD_ACCOUNT_TEST_ID}
          className="min-h-11 justify-self-end"
          disabled={catalogue.data === undefined}
          onClick={() => {
            setOpen({ kind: 'add' });
          }}
        >
          {i18n._('carriers.add')}
        </Button>
      )}
      <ListBody scope={scope} held={held} onOpen={setOpen} />
      <Dialogs
        scope={scope}
        catalogue={catalogue.data}
        open={open}
        onClose={() => {
          setOpen(null);
        }}
      />
    </div>
  );
}
