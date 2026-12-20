import { LtrRun, PhoneDetails } from '@cod/plugin-merchant-shell/shell-api';
import type { CustomerListItemView } from '@cod/shared';
import { formatAmount, formatDzdAmount } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { LIST_TEST_ID, customerPathOf } from '../constants';
import { dayOf, wilayaNameOf } from '../model/view';
import { CustomerIdentity } from './customer-identity';

/** The delivery record in words: how many were delivered and how many came back; quiet when none returned. */
function DeliveryRecord({ item }: { readonly item: CustomerListItemView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="grid gap-1 text-sm">
      <span>{i18n._('customers.record-delivered', { count: item.deliveredCount })}</span>
      {item.returnedCount > 0 && (
        <span className="text-destructive">{i18n._('customers.record-returned', { count: item.returnedCount })}</span>
      )}
    </span>
  );
}

function RowLink({ item }: { readonly item: CustomerListItemView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link
      to={customerPathOf(item.id)}
      aria-label={i18n._('customers.open-customer', { name: item.name ?? item.phone })}
      className="inline-flex min-h-11 items-center hover:underline focus-visible:underline"
    >
      <CustomerIdentity name={item.name} phone={item.phone} isBanned={item.isBanned === true} />
    </Link>
  );
}

function Row({ item, locale }: { readonly item: CustomerListItemView; readonly locale: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow data-customer-id={item.id}>
      <TableHead scope="row" className="text-foreground h-auto py-1 font-normal whitespace-normal">
        <RowLink item={item} />
      </TableHead>
      <TableCell className="whitespace-normal">
        <bdi>{wilayaNameOf(item.wilayaCode, locale) ?? i18n._('customers.none')}</bdi>
      </TableCell>
      <TableCell>
        <LtrRun>{formatAmount(item.ordersCount, locale)}</LtrRun>
      </TableCell>
      <TableCell>
        <DeliveryRecord item={item} />
      </TableCell>
      <TableCell>
        <LtrRun>{formatDzdAmount(item.spent, locale)}</LtrRun>
      </TableCell>
      <TableCell>{item.lastOrderAt === null ? i18n._('customers.none') : dayOf(item.lastOrderAt, locale)}</TableCell>
    </TableRow>
  );
}

/** Wide screens: a real table; the phone's cards below carry the same facts. */
function CustomerTable({
  items,
  locale,
}: {
  readonly items: readonly CustomerListItemView[];
  readonly locale: string;
}) {
  const { i18n } = useLingui();
  return (
    <div className="relative hidden overflow-x-auto md:block">
      <Table aria-label={i18n._('customers.page-title')}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{i18n._('customers.column-customer')}</TableHead>
            <TableHead scope="col">{i18n._('customers.column-wilaya')}</TableHead>
            <TableHead scope="col">{i18n._('customers.column-orders')}</TableHead>
            <TableHead scope="col">{i18n._('customers.column-record')}</TableHead>
            <TableHead scope="col">{i18n._('customers.column-spent')}</TableHead>
            <TableHead scope="col">{i18n._('customers.column-last-order')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <Row key={item.id} item={item} locale={locale} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Phones: one card per customer, identity first, then the facts a merchant scans (D: cards on phones). */
function CustomerCards({
  items,
  locale,
}: {
  readonly items: readonly CustomerListItemView[];
  readonly locale: string;
}) {
  const { i18n } = useLingui();
  return (
    <ul className="grid gap-3 md:hidden">
      {items.map((item) => (
        <li key={item.id} className="bg-card grid gap-2 rounded-lg border p-3">
          <RowLink item={item} />
          <PhoneDetails>
            <span>{wilayaNameOf(item.wilayaCode, locale)}</span>
          </PhoneDetails>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{i18n._('customers.card-orders', { count: item.ordersCount })}</span>
            <LtrRun>{formatDzdAmount(item.spent, locale)}</LtrRun>
          </div>
          <DeliveryRecord item={item} />
          {item.lastOrderAt !== null && (
            <span className="text-muted-foreground text-xs">
              {i18n._('customers.card-last-order', { date: dayOf(item.lastOrderAt, locale) })}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The customers of the page, as a table on wide screens and cards on phones. */
export function CustomerRows(props: { readonly items: readonly CustomerListItemView[] }): ReactNode {
  const { i18n } = useLingui();
  const { locale } = i18n;
  return (
    <div data-testid={LIST_TEST_ID}>
      <CustomerTable items={props.items} locale={locale} />
      <CustomerCards items={props.items} locale={locale} />
    </div>
  );
}
