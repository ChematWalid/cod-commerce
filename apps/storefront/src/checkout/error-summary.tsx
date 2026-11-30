import { CHECKOUT_FIELD_ERRORS, type CheckoutField } from '@cod/shared';
import { type ReactNode, useEffect, useRef } from 'react';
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
 * order. It takes focus when it appears, so a buyer who tapped Confirm hears and sees what is missing. Nothing while
 * no field shows an error.
 */
export function ErrorSummary({ title, errors, messages }: ErrorSummaryProps): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const shown = FIELD_ORDER.flatMap((field) => {
    const key = errors[field];
    return key === undefined ? [] : [{ field, message: messages[key] }];
  });
  const visible = shown.length > 0;
  useEffect(() => {
    if (visible) box.current?.focus();
  }, [visible]);
  if (!visible) return null;
  return (
    <div ref={box} className="error-summary" role="group" aria-labelledby={SUMMARY_TITLE_ID} tabIndex={-1}>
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
