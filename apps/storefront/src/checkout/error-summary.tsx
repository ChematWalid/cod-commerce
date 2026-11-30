import { CHECKOUT_FIELD_ERRORS, type CheckoutField } from '@cod/shared';
import type { ReactNode } from 'react';
import { fieldId } from './cod-form-fields';
import type { CheckoutErrorKey, FieldErrors } from './form-state';

export interface ErrorSummaryProps {
  readonly title: string;
  readonly errors: FieldErrors;
  readonly messages: Readonly<Record<CheckoutErrorKey, string>>;
}

/** The form's fields in their on-screen order. */
const FIELD_ORDER = Object.keys(CHECKOUT_FIELD_ERRORS) as CheckoutField[];

const SUMMARY_TITLE_ID = 'cod-error-summary';

/**
 * Every error the form shows, at its top, each a link that moves focus to its field (WCAG 3.3.1), in the fields'
 * order. Nothing while no field shows an error.
 */
export function ErrorSummary({ title, errors, messages }: ErrorSummaryProps): ReactNode {
  const shown = FIELD_ORDER.flatMap((field) => {
    const key = errors[field];
    return key === undefined ? [] : [{ field, message: messages[key] }];
  });
  if (shown.length === 0) return null;
  return (
    <div className="error-summary" role="group" aria-labelledby={SUMMARY_TITLE_ID}>
      <h3 id={SUMMARY_TITLE_ID}>{title}</h3>
      <ul>
        {shown.map(({ field, message }) => (
          <li key={field}>
            <a
              href={`#${fieldId(field)}`}
              onClick={() => {
                document.getElementById(fieldId(field))?.focus();
              }}
            >
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
