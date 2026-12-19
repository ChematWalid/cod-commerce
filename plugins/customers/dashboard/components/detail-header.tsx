import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { CustomerDetailView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toast,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { createOrderPathOf } from '../constants';
import { dayOf, nameOf, REASON_LABEL_IDS, telUrlOf, whatsappUrlOf } from '../model/view';

interface HeaderProps {
  readonly customer: CustomerDetailView;
  readonly canBlock: boolean;
  readonly canUnblock: boolean;
  readonly busy: boolean;
  readonly onBlock: () => void;
  readonly onUnblock: () => void;
}

/** The whole name line: the buyer's name or phone, Blocked with its reason, and "customer since". */
function Title({ customer }: { readonly customer: CustomerDetailView }): ReactNode {
  const { i18n } = useLingui();
  const name = nameOf(customer.name);
  return (
    <div className="grid gap-1">
      <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">
        {name === null ? <LtrRun>{customer.phone}</LtrRun> : <bdi>{name}</bdi>}
      </h1>
      {name !== null && (
        <p className="text-muted-foreground">
          <LtrRun>{customer.phone}</LtrRun>
        </p>
      )}
      {customer.firstOrderAt !== null && (
        <p className="text-muted-foreground text-sm">
          {i18n._('customers.since', { date: dayOf(customer.firstOrderAt, i18n.locale) })}
        </p>
      )}
      {customer.isBanned && (
        <Badge variant="destructive" className="w-fit">
          {customer.banReason === null
            ? i18n._('customers.badge-blocked')
            : i18n._('customers.badge-blocked-reason', { reason: i18n._(REASON_LABEL_IDS[customer.banReason]) })}
        </Badge>
      )}
    </div>
  );
}

/** More actions: Copy phone (only when the API let the viewer see it) and Block or Unblock; rare actions live here. */
function MoreActions(props: HeaderProps): ReactNode {
  const { i18n } = useLingui();
  const { customer } = props;
  const copy = (): void => {
    void navigator.clipboard.writeText(customer.phone).then(
      () => {
        toast.success(i18n._('customers.phone-copied'));
      },
      () => {
        toast.error(i18n._('customers.error-generic'));
      },
    );
  };
  if (!customer.phoneVisible && !props.canBlock && !props.canUnblock) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" disabled={props.busy} />}>
        {i18n._('customers.more-actions')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {customer.phoneVisible && <DropdownMenuItem onClick={copy}>{i18n._('customers.copy-phone')}</DropdownMenuItem>}
        {customer.isBanned && props.canUnblock && (
          <DropdownMenuItem onClick={props.onUnblock}>{i18n._('customers.unblock')}</DropdownMenuItem>
        )}
        {!customer.isBanned && props.canBlock && (
          <DropdownMenuItem variant="destructive" onClick={props.onBlock}>
            {i18n._('customers.block')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Name, phone, and the three everyday actions; WhatsApp and Call exist only when the API gave a number to use. */
export function DetailHeader(props: HeaderProps): ReactNode {
  const { i18n } = useLingui();
  const { customer } = props;
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <Title customer={customer} />
      <div className="flex flex-wrap items-center gap-2">
        {customer.phoneVisible && (
          <>
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={whatsappUrlOf(customer.phone)} target="_blank" rel="noreferrer" />}
            >
              {i18n._('customers.whatsapp')}
            </Button>
            <Button variant="outline" nativeButton={false} render={<a href={telUrlOf(customer.phone)} />}>
              {i18n._('customers.call')}
            </Button>
            <Button nativeButton={false} render={<Link to={createOrderPathOf(customer.phone)} />}>
              {i18n._('customers.create-order')}
            </Button>
          </>
        )}
        <MoreActions {...props} />
      </div>
    </div>
  );
}
