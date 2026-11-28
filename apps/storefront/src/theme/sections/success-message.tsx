import type { ReactNode } from 'react';
import { SuccessOrder } from '../../views/success-view';
import type { SectionProps } from '../section-props';

/** The thank-you message after an order, with its number when this tab just placed one, and a way back. */
export function SuccessMessage({ data }: SectionProps): ReactNode {
  return <SuccessOrder locale={data.locale} />;
}
