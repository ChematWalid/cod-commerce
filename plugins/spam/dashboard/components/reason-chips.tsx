import type { HoldReason } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { reasonChipsOf } from '../model/held-view';

/** Why a submit is held, one readable chip per reason ("Unlikely phone number: 1 different digit"). */
export function ReasonChips({ reasons }: { readonly reasons: readonly HoldReason[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul className="flex flex-wrap gap-1">
      {reasonChipsOf(reasons).map((chip) => (
        <li key={chip.code}>
          <Badge variant="outline" className="whitespace-normal text-start">
            {i18n._(chip.messageId, chip.values)}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
