import type { CarrierAccountDetails, CarrierCatalogueView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useLocalFormat,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ACCOUNT_TEST_ID, ACCOUNTS_TEST_ID } from '../constants';
import { type AccountState, accountStateOf } from '../model/account-state';
import { systemNameOf } from '../model/catalogue';
import { type AccountAction, accountActionsOf, ACTION_LABEL_IDS } from '../model/list-view';
import { CarrierName } from './carrier-name';
import { PriceLine } from './price-line';

export interface AccountListProps {
  readonly accounts: readonly CarrierAccountDetails[];
  readonly catalogue: CarrierCatalogueView | undefined;
  readonly held: ReadonlySet<string>;
  readonly onAction: (action: AccountAction, account: CarrierAccountDetails) => void;
}

type RowProps = Omit<AccountListProps, 'accounts'> & { readonly account: CarrierAccountDetails };

function RowMenu({ account, held, onAction }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const actions = accountActionsOf(held, account);
  if (actions.length === 0) return null;
  const label = i18n._('carriers.row-actions', { name: account.name });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon" variant="ghost" className="size-11" aria-label={label} />}>
        ⋮
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action}
            variant={action === 'delete' ? 'destructive' : 'default'}
            onClick={() => {
              onAction(action, account);
            }}
          >
            {i18n._(ACTION_LABEL_IDS[action])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The account's name, with its system under it unless the name already says it. */
function Identity({ account, catalogue }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const system = systemNameOf(catalogue, account.system, i18n.locale);
  return (
    <span className="grid justify-items-start gap-1 [overflow-wrap:anywhere]">
      <span className="font-medium">
        <CarrierName>{account.name}</CarrierName>
      </span>
      {system !== account.name && (
        <span className="text-muted-foreground text-xs">
          <CarrierName>{system}</CarrierName>
        </span>
      )}
    </span>
  );
}

function Assignee({ account }: RowProps): ReactNode {
  const { i18n } = useLingui();
  if (account.assignee === null) return i18n._('carriers.none');
  return <bdi>{account.assignee.name ?? i18n._('carriers.assignee-gone')}</bdi>;
}

const SIGN_IN_TEXTS: Readonly<
  Record<Exclude<AccountState, 'active'>, { readonly badge: string; readonly hint: string; readonly ask: string }>
> = {
  'auth-failed': {
    badge: 'carriers.status-auth-failed',
    hint: 'carriers.auth-failed-hint',
    ask: 'carriers.auth-failed-ask',
  },
  'connect-only': {
    badge: 'carriers.status-unchecked',
    hint: 'carriers.connect-only-notice',
    ask: 'carriers.connect-only-notice',
  },
  unchecked: { badge: 'carriers.status-unchecked', hint: 'carriers.unchecked-hint', ask: 'carriers.unchecked-ask' },
};

/** Quiet while the sign-in works; one that was refused or never checked says what to do and opens the edit form. */
function SignIn({ account, held, onAction }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const state = accountStateOf(account);
  if (state === 'active') {
    return <span className="text-muted-foreground">{i18n._('carriers.status-active')}</span>;
  }
  const canEdit = accountActionsOf(held, account).includes('edit');
  const texts = SIGN_IN_TEXTS[state];
  return (
    <span className="grid justify-items-start gap-1">
      <Badge variant={state === 'auth-failed' ? 'destructive' : 'outline'}>{i18n._(texts.badge)}</Badge>
      <span className="text-xs whitespace-normal">{i18n._(canEdit ? texts.hint : texts.ask)}</span>
      {canEdit && state !== 'connect-only' && (
        <Button
          variant="outline"
          size="sm"
          className="min-h-11"
          aria-label={i18n._('carriers.fix-named', { name: account.name })}
          onClick={() => {
            onAction('edit', account);
          }}
        >
          {i18n._('carriers.action-edit')}
        </Button>
      )}
    </span>
  );
}

function Status(props: RowProps): ReactNode {
  return (
    <span className="grid justify-items-start gap-1">
      <SignIn {...props} />
      <PriceLine account={props.account} />
    </span>
  );
}

const COLUMN_IDS = [
  'carriers.column-agent',
  'carriers.column-assignee',
  'carriers.column-status',
  'carriers.column-created',
] as const;

function HeaderRow(): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      {COLUMN_IDS.map((column) => (
        <TableHead key={column} scope="col" className="text-start">
          {i18n._(column)}
        </TableHead>
      ))}
      <TableHead scope="col">
        <span className="sr-only">{i18n._('carriers.column-actions')}</span>
      </TableHead>
    </TableRow>
  );
}

function AccountRow(props: RowProps): ReactNode {
  const { formatDate } = useLocalFormat();
  return (
    <TableRow data-testid={ACCOUNT_TEST_ID}>
      <TableHead scope="row" className="text-foreground h-auto py-2 font-normal whitespace-normal">
        <Identity {...props} />
      </TableHead>
      <TableCell>
        <Assignee {...props} />
      </TableCell>
      <TableCell>
        <Status {...props} />
      </TableCell>
      <TableCell>{formatDate(props.account.createdAt, { dateStyle: 'medium' })}</TableCell>
      <TableCell className="text-end">
        <RowMenu {...props} />
      </TableCell>
    </TableRow>
  );
}

function AccountTable({ accounts, ...props }: AccountListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="relative hidden overflow-x-auto md:block">
      <Table aria-label={i18n._('carriers.list-title')}>
        <TableHeader>
          <HeaderRow />
        </TableHeader>
        <TableBody>
          {accounts.map((account) => (
            <AccountRow key={account.id} account={account} {...props} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Phones: one card per account, the same facts, the menu beside the name. */
function AccountCards({ accounts, ...props }: AccountListProps): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  return (
    <ul className="grid gap-3 md:hidden" aria-label={i18n._('carriers.list-title')}>
      {accounts.map((account) => (
        <li key={account.id} data-testid={ACCOUNT_TEST_ID} className="bg-card grid gap-2 rounded-lg border p-3">
          <div className="flex items-start justify-between gap-2">
            <Identity account={account} {...props} />
            <RowMenu account={account} {...props} />
          </div>
          {account.assignee !== null && (
            <p className="text-sm">
              {i18n._('carriers.column-assignee')}: <Assignee account={account} {...props} />
            </p>
          )}
          <div className="text-sm">
            <Status account={account} {...props} />
          </div>
          <p className="text-muted-foreground text-xs">
            {i18n._('carriers.card-created', { date: formatDate(account.createdAt, { dateStyle: 'medium' }) })}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** The connected accounts, as a table on wide screens and cards on phones. */
export function AccountList(props: AccountListProps): ReactNode {
  return (
    <div data-testid={ACCOUNTS_TEST_ID}>
      <AccountTable {...props} />
      <AccountCards {...props} />
    </div>
  );
}
