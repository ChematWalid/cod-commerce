import { Day, Money, NameText } from '@cod/plugin-merchant-shell/shell-api';
import type { CorrectionView, MemberNamesView, WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ByMember } from '../../components/footnote';
import { correctionIdOf } from '../model/booked-view';

interface StandingProps {
  readonly amount: number;
  readonly currency?: WalletCurrency;
}

export function StandingAmount(props: StandingProps): ReactNode {
  const { i18n } = useLingui();
  return props.amount === 0 ? i18n._('finance.cost-cancelled') : <Money {...props} />;
}

interface CorrectionsProps {
  readonly bookedAmount: number;
  readonly currency?: WalletCurrency;
  readonly corrections: readonly CorrectionView[];
  readonly members: MemberNamesView;
}

export function Corrections({ bookedAmount, corrections, members, ...money }: CorrectionsProps): ReactNode {
  const { i18n } = useLingui();
  if (corrections.length === 0) return null;
  return (
    <ul aria-label={i18n._('finance.corrections')} className="text-muted-foreground grid gap-1 text-sm">
      <li>
        {i18n._('finance.first-recorded')} <Money amount={bookedAmount} {...money} />
      </li>
      {corrections.map((correction) => (
        <li key={correction.id}>
          {i18n._(correctionIdOf(correction))} <Money amount={correction.amount} {...money} /> ·{' '}
          <Day at={correction.createdAt} />
          {correction.actorId !== null && (
            <>
              {' · '}
              <ByMember memberId={correction.actorId} members={members} />
            </>
          )}
          {correction.note !== null && (
            <>
              {' · '}
              <NameText>{correction.note}</NameText>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
