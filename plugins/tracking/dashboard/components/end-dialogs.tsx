import { Modal, SelectField, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CorrectedParcelEnd, isolateLtr, TRACKING_ROUTES, type TrackingDetail } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import {
  businessDayOf,
  type Contradiction,
  correctionBodyOf,
  type CorrectionDraft,
  correctionsOffered,
  needsReason,
} from '../model/end-correction';
import { contradictionIn, mayHaveSaved } from '../model/errors';
import { useTrackingWrite } from '../queries';
import { LostDayField, ReasonField } from './loss-fields';
import { numberOf } from './parcel-cells';

interface EndDialogProps {
  readonly scope: StoreScope | null;
  readonly detail: TrackingDetail;
  readonly onClose: () => void;
}

/** Says what a loss does, then marks the parcel lost. */
function MarkLostDialog({ scope, detail, onClose }: EndDialogProps): ReactNode {
  const { i18n } = useLingui();
  const write = useTrackingWrite(scope);
  const [reason, setReason] = useState('');
  const [lostAt, setLostAt] = useState<string | undefined>(() => businessDayOf(new Date()));
  const [isAsked, setIsAsked] = useState(false);
  const isComplete = reason.trim() !== '' && lostAt !== undefined;
  const send = () => {
    setIsAsked(true);
    if (!isComplete) return;
    const body = { reason: reason.trim(), lostAt };
    write.mutate(
      { path: TRACKING_ROUTES.lost.replace(':id', detail.id), method: 'POST', body },
      {
        onSettled: (_data, error) => {
          if (mayHaveSaved(error)) onClose();
        },
      },
    );
  };
  return (
    <Modal
      testId="tracking-mark-lost"
      title={i18n._('tracking.lost-title')}
      description={i18n._('tracking.lost-body', { number: isolateLtr(numberOf(detail)) })}
      closeLabel={i18n._('tracking.go-back')}
      submit={{ label: i18n._('tracking.lost-confirm'), destructive: true, pending: write.isPending, onSubmit: send }}
      onClose={onClose}
    >
      <ReasonField labelId="tracking.lost-reason" value={reason} onChange={setReason} />
      <LostDayField dispatchedAt={detail.dispatchedAt} value={lostAt} onChange={setLostAt} />
      <Missing isShown={isAsked && !isComplete} />
    </Modal>
  );
}

function Missing({ isShown }: { readonly isShown: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="alert" className="text-destructive text-sm empty:hidden">
      {isShown ? i18n._('tracking.end-incomplete') : null}
    </p>
  );
}

const WHAT_HAPPENED: Readonly<Record<CorrectedParcelEnd, string>> = {
  on_the_way: 'tracking.correct-on-the-way',
  delivered: 'tracking.correct-delivered',
  returned: 'tracking.correct-returned',
  lost: 'tracking.correct-lost',
};

/** The processed returns that would be undone, unit by unit. */
function Undone({ contradiction }: { readonly contradiction: Contradiction }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Alert variant="destructive" data-testid="tracking-undone">
      <AlertDescription className="grid gap-2">
        <p>{i18n._(contradiction.mayReverse ? 'tracking.undo-returns' : 'tracking.undo-returns-refused')}</p>
        <ul className="list-disc ps-4">
          {contradiction.returns.map(({ id, restock, damaged, missing }) => (
            <li key={id}>{i18n._('tracking.undo-return', { restock, damaged, missing })}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** The carrier's present word, which the member decides against or adopts. */
function CarrierWord({ word }: { readonly word: string | null }): ReactNode {
  const { i18n } = useLingui();
  if (word === null) return null;
  return (
    <p className="text-sm [overflow-wrap:anywhere]">
      {i18n._('tracking.carrier-says')} <bdi className="font-medium">{word}</bdi>
    </p>
  );
}

function useCorrection({ scope, detail, onClose }: EndDialogProps, end: NonNullable<TrackingDetail['end']>) {
  const write = useTrackingWrite(scope);
  const offered = correctionsOffered(end);
  const [draft, setDraft] = useState<CorrectionDraft>({
    to: offered[0] ?? 'on_the_way',
    reason: '',
    lostAt: businessDayOf(new Date()),
  });
  const [isAsked, setIsAsked] = useState(false);
  const contradiction = contradictionIn(write.error);
  const body = correctionBodyOf(end, draft, contradiction);
  return {
    ...{ offered, draft, contradiction, isPending: write.isPending, isIncomplete: isAsked && body === null },
    change: (changed: Partial<CorrectionDraft>) => {
      write.reset();
      setDraft({ ...draft, ...changed });
    },
    send: () => {
      setIsAsked(true);
      if (body === null) return;
      write.mutate(
        { path: TRACKING_ROUTES.correctEnd.replace(':id', detail.id), method: 'POST', body },
        {
          onSettled: (_data, error) => {
            if (mayHaveSaved(error)) onClose();
          },
        },
      );
    },
  };
}

type Ended = EndDialogProps & { readonly end: NonNullable<TrackingDetail['end']> };

function CorrectionFields({
  detail,
  end,
  correction,
}: Omit<Ended, 'scope' | 'onClose'> & { readonly correction: ReturnType<typeof useCorrection> }): ReactNode {
  const { i18n } = useLingui();
  const { offered, draft, isPending, change } = correction;
  return (
    <>
      <SelectField
        label={i18n._('tracking.correct-what')}
        value={draft.to}
        disabled={isPending}
        choices={offered.map((to) => ({ value: to, label: i18n._(WHAT_HAPPENED[to]) }))}
        onChange={(to) => {
          change({ to: to as CorrectedParcelEnd });
        }}
      />
      {needsReason(end, draft.to) && (
        <ReasonField
          labelId={draft.to === 'lost' ? 'tracking.lost-reason' : 'tracking.correct-reason'}
          value={draft.reason}
          onChange={(reason) => {
            change({ reason });
          }}
        />
      )}
      {draft.to === 'lost' && (
        <LostDayField
          dispatchedAt={detail.dispatchedAt}
          value={draft.lostAt}
          onChange={(lostAt) => {
            change({ lostAt });
          }}
        />
      )}
    </>
  );
}

/** Asks what really happened to a parcel whose end is wrong, and names the returns that would be undone. */
function CorrectEndDialog(props: Ended): ReactNode {
  const { detail, end, onClose } = props;
  const { i18n } = useLingui();
  const correction = useCorrection(props, end);
  const { contradiction, isPending, isIncomplete, send } = correction;
  const mayGoOn = contradiction === null || contradiction.mayReverse;
  const label = i18n._(contradiction === null ? 'tracking.correct-save' : 'tracking.correct-undo-save');
  const submit = { label, destructive: contradiction !== null, pending: isPending, onSubmit: send };
  return (
    <Modal
      testId="tracking-correct-end"
      title={i18n._('tracking.correct-title')}
      description={i18n._('tracking.correct-body', { number: isolateLtr(numberOf(detail)) })}
      closeLabel={i18n._('tracking.go-back')}
      {...(mayGoOn ? { submit } : {})}
      onClose={onClose}
    >
      <CarrierWord word={detail.rawTrackingStatus} />
      <CorrectionFields detail={detail} end={end} correction={correction} />
      {contradiction !== null && <Undone contradiction={contradiction} />}
      <Missing isShown={isIncomplete} />
    </Modal>
  );
}

/** The parcel's end: marked lost while it has none, corrected once it has one. */
export function EndDialog(props: EndDialogProps): ReactNode {
  const { end } = props.detail;
  return end === null ? <MarkLostDialog {...props} /> : <CorrectEndDialog {...props} end={end} />;
}
