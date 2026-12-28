import type { LineProblem } from '@cod/shared';
import { type ReactNode, useEffect, useRef } from 'react';
import type { LineProblemTexts } from '../i18n/line-problem-texts';
import { COD_FORM_ID } from './constants';

export interface LineProblemsNoticeProps {
  readonly problems: readonly LineProblem[];
  readonly lineNames: Readonly<Record<string, string>>;
  readonly texts: LineProblemTexts;
  readonly fallback: string;
  readonly takesFocus: boolean;
}

export function LineProblemsNotice(props: LineProblemsNoticeProps): ReactNode {
  const { problems, lineNames, texts, fallback, takesFocus } = props;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const lostWithTheForm = document.activeElement === document.body;
    if (takesFocus && lostWithTheForm) box.current?.focus();
  }, [takesFocus]);
  return (
    <div ref={box} id={COD_FORM_ID} className="checkout-notice" role="alert" tabIndex={-1}>
      {problems.length === 0 ? (
        fallback
      ) : (
        <ul>
          {problems.map(({ variantId, reason }, index) => (
            <li key={index}>
              <strong>{lineNames[variantId]}</strong> {texts[reason]}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
