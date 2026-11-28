'use client';

import { formatMessage, MAX_CODE_INPUT_LENGTH, type PublicQuote, type StorefrontLocale } from '@cod/shared';
import { type ReactNode, useState } from 'react';
import { addCode, type CodeFeedback, codeFeedback } from './code-feedback';

/** The code field's labels in the store's language, written by the server. */
export interface DiscountCodeLabels {
  readonly code: string;
  readonly codeApply: string;
  readonly codeRemove: string;
}

export interface DiscountCodeProps {
  readonly locale: StorefrontLocale;
  readonly labels: DiscountCodeLabels;
  /** The codes sent with the quote, as typed. */
  readonly codes: readonly string[];
  /** The quote of those codes; its `applied` and `rejectedCodes` say what each one did. */
  readonly quote: PublicQuote | null;
  readonly onChange: (codes: readonly string[]) => void;
}

const DISCOUNT_CODE_INPUT_ID = 'cod-discount-code';

function feedbackText(locale: StorefrontLocale, feedback: CodeFeedback): string {
  const key =
    feedback.state === 'accepted' ? 'checkout.codeAccepted' : (`checkout.codeRejected.${feedback.reason}` as const);
  return formatMessage(locale, key, { code: feedback.code });
}

function CodeList({ locale, labels, codes, quote, onChange }: DiscountCodeProps): ReactNode {
  const feedback = quote === null ? [] : codeFeedback(codes, quote);
  return (
    <ul className="discount-codes" aria-live="polite">
      {codes.map((code) => {
        const entry = feedback.find((candidate) => candidate.code === code);
        return (
          <li key={code} data-code-state={entry?.state ?? 'pending'}>
            <span>{entry === undefined ? code : feedbackText(locale, entry)}</span>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                onChange(codes.filter((kept) => kept !== code));
              }}
            >
              {labels.codeRemove}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The discount code field of the checkout: typed codes go into the cart quote, and each one shows what the quote
 * said about it (applied, or the public reason it was refused). The engine alone decides what a code is worth.
 */
export function DiscountCode(props: DiscountCodeProps): ReactNode {
  const { labels, codes, onChange } = props;
  const [typed, setTyped] = useState('');
  const apply = (): void => {
    onChange(addCode(codes, typed));
    setTyped('');
  };
  return (
    <div className="discount-code">
      <label htmlFor={DISCOUNT_CODE_INPUT_ID}>{labels.code}</label>
      <div className="discount-code-entry">
        <input
          id={DISCOUNT_CODE_INPUT_ID}
          type="text"
          autoComplete="off"
          maxLength={MAX_CODE_INPUT_LENGTH}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            apply();
          }}
        />
        <button type="button" className="button discount-code-apply" onClick={apply}>
          {labels.codeApply}
        </button>
      </div>
      <CodeList {...props} />
    </div>
  );
}
