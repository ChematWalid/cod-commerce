import { STOREFRONT_PAGE_PATHS } from '@cod/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { goToCartLine } from '../client/order-form-focus';
import { cartLineInfoId } from './constants';

export interface CheckoutLinkProps {
  readonly label: string;
  readonly blockedBy: string | undefined;
}

export function CheckoutLink({ label, blockedBy }: CheckoutLinkProps): ReactNode {
  if (blockedBy === undefined) {
    return (
      <Link href={STOREFRONT_PAGE_PATHS.checkout} className="button">
        {label}
      </Link>
    );
  }
  return (
    <Link
      href={STOREFRONT_PAGE_PATHS.checkout}
      className="button"
      aria-disabled
      aria-describedby={cartLineInfoId(blockedBy)}
      onClick={(event) => {
        event.preventDefault();
        goToCartLine(blockedBy);
      }}
    >
      {label}
    </Link>
  );
}
