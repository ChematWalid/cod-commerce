import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CarrierAccountDetails, type CarrierCatalogueView, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { availableSystemOf, type FormSystem, nameIn } from '../model/catalogue';
import { AccountFormBody } from './account-form';
import { CatalogueStep } from './catalogue-step';

export interface AccountDialogProps {
  readonly scope: StoreScope | null;
  readonly catalogue: CarrierCatalogueView;
  /** The account to edit; null to connect a new one, which starts at the catalogue. */
  readonly account: CarrierAccountDetails | null;
  readonly onClose: () => void;
}

interface HeaderProps {
  readonly system: FormSystem | null;
  readonly account: CarrierAccountDetails | null;
}

function Header({ system, account }: HeaderProps): ReactNode {
  const { i18n } = useLingui();
  const name = system === null ? '' : isolateName(nameIn(system.names, i18n.locale));
  const title =
    account !== null
      ? i18n._('carriers.edit-title', { name: isolateName(account.name) })
      : system === null
        ? i18n._('carriers.catalogue-title')
        : i18n._('carriers.connect-title', { name });
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>
        {i18n._(system === null ? 'carriers.catalogue-hint' : 'carriers.form-hint')}
      </DialogDescription>
    </DialogHeader>
  );
}

interface BodyProps extends AccountDialogProps {
  readonly system: FormSystem | null;
  readonly onPick: (key: string | null) => void;
}

/** The catalogue until a system is picked, then its form; an account whose adapter is gone only says so. */
function Body({ scope, catalogue, account, system, onPick, onClose }: BodyProps): ReactNode {
  const { i18n } = useLingui();
  if (system === null) {
    if (account === null) return <CatalogueStep catalogue={catalogue} onPick={onPick} />;
    return (
      <p role="alert" className="text-sm">
        {i18n._('carriers.error-unavailable')}
      </p>
    );
  }
  return (
    <>
      {account === null && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 justify-self-start"
          onClick={() => {
            onPick(null);
          }}
        >
          {i18n._('carriers.back')}
        </Button>
      )}
      <AccountFormBody key={system.key} scope={scope} system={system} account={account} onClose={onClose} />
    </>
  );
}

/** Connect (catalogue, then the form) and edit (the form) in one dialog. */
export function AccountDialog(props: AccountDialogProps): ReactNode {
  const [picked, setPicked] = useState<string | null>(props.account?.system ?? null);
  const system = picked === null ? null : availableSystemOf(props.catalogue, picked);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <Header system={system} account={props.account} />
        <Body {...props} system={system} onPick={setPicked} />
      </DialogContent>
    </Dialog>
  );
}
