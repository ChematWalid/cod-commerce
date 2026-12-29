import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CollectionsView, type CollectionView, FINANCE_ROUTES, type MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PAYOUT_TEST_ID } from '../constants';
import type { Access } from '../model/access';
import { DIFFERENCE_IDS, undoCollectionOf } from '../model/charge-entries';
import type { EntrySpec } from '../model/entry';
import { membersOf, usePages } from '../queries';
import { ActionButton } from './action-button';
import { CARRIER_CHARGES, Count, Day, Money, Name, SignedMoney } from './atoms';
import { Loaded, NothingHere, Section, ShowMore } from './list-states';
import { Member } from './member';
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
        <Name>{name}</Name>
      </span>
      {payout.isOpeningBalance && <span className="text-sm">{i18n._('finance.opening-balance')}</span>}
      {!payout.isOpeningBalance && payout.walletId === null && (
        <span className="text-sm">{i18n._('finance.not-into-wallet')}</span>
      )}
      {payout.note !== null && (
        <span className="text-muted-foreground text-sm">
          <Name>{payout.note}</Name>
        </span>
      )}
      <Member id={payout.actorId} members={members} />
      {payout.undoneAt !== null && (
        <span className="cod-text-warning grid text-sm">
          <span>
            {i18n._('finance.undone-on')} <Day at={payout.undoneAt} />
          </span>
          {payout.undoNote !== null && <Name>{payout.undoNote}</Name>}
          <Member id={payout.undoneById} members={members} />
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
  Pick<PayoutListProps, 'access' | 'onOpen'> & { readonly of: string };

function UndoPayout({ payout, access, onOpen, of }: UndoPayoutProps): ReactNode {
  if (!access.undoesCollections || payout.undoneAt !== null) return null;
  return (
    <ActionButton
      labelId="finance.undo"
      of={of}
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
        { labelId: 'finance.col-date', cell: ({ createdAt }) => <Day at={createdAt} /> },
        {
          labelId: 'finance.amount-received',
          cell: ({ receivedAmount }) => <SignedMoney amount={receivedAmount} words={RECEIVED} />,
        },
        { labelId: 'finance.orders', cell: ({ orderCount }) => <Count value={orderCount} /> },
        {
          labelId: 'finance.charges-in-it',
          cell: ({ charges }) => <SignedMoney amount={charges} words={CARRIER_CHARGES} />,
        },
        { labelId: 'finance.col-difference', cell: (payout) => <PayoutDifference payout={payout} /> },
        {
          labelId: 'finance.col-actions',
          cell: (payout) => <UndoPayout {...{ payout, access, onOpen }} of={carrierOf(payout)} />,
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
      <Loaded answer={payouts}>
        {({ pages }) => {
          const rows = pages.flatMap((page) => page.rows);
          if (rows.length === 0) return <NothingHere titleId="finance.payouts-empty" />;
          return (
            <>
              <PayoutTable {...props} rows={rows} members={membersOf(pages)} />
              <ShowMore pages={payouts} />
            </>
          );
        }}
      </Loaded>
    </Section>
  );
}
