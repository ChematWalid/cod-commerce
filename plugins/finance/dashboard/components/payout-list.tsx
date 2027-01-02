import { type StoreScope, NameText, CountText } from '@cod/plugin-merchant-shell/shell-api';
import { type CollectionsView, type CollectionView, FINANCE_ROUTES, type MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PAYOUT_TEST_ID } from '../constants';
import { useWords } from '../hooks/use-words';
import type { Access } from '../model/access';
import { DIFFERENCE_IDS, undoCollectionOf } from '../model/charge-entries';
import type { EntrySpec } from '../model/entry';
import { usePages } from '../queries';
import { ActionButton } from './action-button';
import { CARRIER_CHARGES, Day, Money, SignedMoney } from './atoms';
import { Footnote } from './footnote';
import { NothingHere, Section } from './list-states';
import { PagedList } from './paged-list';
import { RowList } from './row-list';

interface PayoutListProps {
  readonly scope: StoreScope | null;
  readonly access: Access;
  readonly nameOf: (carrierId: string) => string | undefined;
  readonly onOpen: (spec: EntrySpec) => void;
}

interface PayoutProps {
  readonly payout: CollectionView;
  readonly members: MemberNamesView;
}

function PayoutWords({ payout, members, name }: PayoutProps & { readonly name: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <NameText>{name}</NameText>
      </span>
      {payout.isOpeningBalance && <span className="text-sm">{i18n._('finance.opening-balance')}</span>}
      {!payout.isOpeningBalance && payout.walletId === null && (
        <span className="text-sm">{i18n._('finance.not-into-wallet')}</span>
      )}
      <Footnote note={payout.note} memberId={payout.actorId} members={members} />
      {payout.undoneAt !== null && (
        <span className="cod-text-warning grid text-sm">
          <span>
            {i18n._('finance.undone-on')} <Day at={payout.undoneAt} />
          </span>
          <Footnote note={payout.undoNote} memberId={payout.undoneById} members={members} />
        </span>
      )}
    </div>
  );
}

function PayoutDifference({ payout }: Pick<PayoutProps, 'payout'>): ReactNode {
  const { i18n } = useLingui();
  if (payout.difference === 0) return i18n._('finance.as-expected');
  return (
    <ul className="grid gap-1">
      {payout.differences.map(({ category, amount }) => (
        <li key={category} className="text-sm">
          {i18n._(DIFFERENCE_IDS[category])}: <Money amount={amount} />{' '}
          {i18n._(amount < 0 ? 'finance.less-than-expected' : 'finance.more-than-expected')}
        </li>
      ))}
    </ul>
  );
}

const RECEIVED = { plus: '', minus: 'finance.you-owe', none: '' } as const;

type UndoPayoutProps = Pick<PayoutProps, 'payout'> &
  Pick<PayoutListProps, 'access' | 'onOpen'> & { readonly name: string };

function UndoPayout({ payout, access, onOpen, name }: UndoPayoutProps): ReactNode {
  const { money, day, list } = useWords();
  if (!access.undoesCollections || payout.undoneAt !== null) return null;
  return (
    <ActionButton
      labelId="finance.undo"
      of={list([name, money(payout.receivedAmount), day(payout.occurredAt)])}
      onPress={() => {
        onOpen(undoCollectionOf(payout));
      }}
    />
  );
}

function PayoutTable({ access, nameOf, onOpen, rows, members }: PayoutTableProps): ReactNode {
  const { i18n } = useLingui();
  const carrierOf = ({ carrierAccountId }: CollectionView): string =>
    nameOf(carrierAccountId) ?? i18n._('finance.a-carrier');
  return (
    <RowList
      labelId="finance.payouts"
      testId={PAYOUT_TEST_ID}
      rows={rows}
      columns={[
        {
          labelId: 'finance.col-carrier',
          cell: (payout) => <PayoutWords payout={payout} members={members} name={carrierOf(payout)} />,
        },
        { labelId: 'finance.col-date', cell: ({ occurredAt }) => <Day at={occurredAt} /> },
        {
          labelId: 'finance.amount-received',
          cell: ({ receivedAmount }) => <SignedMoney amount={receivedAmount} words={RECEIVED} />,
        },
        { labelId: 'finance.orders-title', cell: ({ orderCount }) => <CountText count={orderCount} /> },
        {
          labelId: 'finance.charges-in-it',
          cell: ({ charges }) => <SignedMoney amount={charges} words={CARRIER_CHARGES} />,
        },
        { labelId: 'finance.col-difference', cell: (payout) => <PayoutDifference payout={payout} /> },
        {
          labelId: 'finance.col-actions',
          cell: (payout) => <UndoPayout {...{ payout, access, onOpen }} name={carrierOf(payout)} />,
        },
      ]}
    />
  );
}

interface PayoutTableProps extends Omit<PayoutListProps, 'scope'> {
  readonly rows: readonly CollectionView[];
  readonly members: MemberNamesView;
}

export function PayoutList({ scope, ...props }: PayoutListProps): ReactNode {
  const payouts = usePages<CollectionsView>(scope, FINANCE_ROUTES.payouts);
  return (
    <Section titleId="finance.payouts">
      <PagedList list={payouts} empty={<NothingHere titleId="finance.payouts-empty" />}>
        {(rows, members) => <PayoutTable {...props} rows={rows} members={members} />}
      </PagedList>
    </Section>
  );
}
