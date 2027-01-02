import { Modal, SelectField, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CorrectedParcelEnd, isolateLtr, isolateName, TRACKING_ROUTES, type TrackingDetail } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription } from '@vendure/dashboard';
import { type ReactNode, type RefObject, useState } from 'react';
import { useFocusOnceEnded } from '../hooks/use-focus-once-ended';
import {
  businessDayOf,
  type Contradiction,
  correctionBodyOf,
  type CorrectionDraft,
  correctionsOffered,
  needsReason,
  undoneLinesOf,
} from '../model/end-correction';
import { closesEndDialog, contradictionIn } from '../model/errors';
import { useTrackingWrite } from '../queries';
import { CountedSinceList } from './counted-since-list';
import { LostDayField, ReasonField } from './loss-fields';
import { numberOf } from './parcel-cells';

interface EndDialogProps {
  readonly scope: StoreScope | null;
  readonly detail: TrackingDetail;
  readonly heading: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

type ChosenEndProps = Pick<EndDialogProps, 'scope' | 'detail' | 'onClose'> & {
  readonly finalFocus: () => HTMLElement | true;
  readonly onEnded: () => void;
};

function MarkLostDialog({ scope, detail, finalFocus, onEnded, onClose }: ChosenEndProps): ReactNode {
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
          if (closesEndDialog(error)) onEnded();
        },
      },
    );
  };
  return (
    <Modal
      testId="tracking-mark-lost"
      finalFocus={finalFocus}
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

function Undone({ contradiction }: { readonly contradiction: Contradiction }): ReactNode {
  const { i18n } = useLingui();
  const lines = undoneLinesOf(contradiction.returns);
  return (
    <Alert variant="destructive" data-testid="tracking-undone">
      <AlertDescription className="grid gap-2">
        <p>{i18n._(contradiction.mayReverse ? 'tracking.undo-returns' : 'tracking.undo-returns-refused')}</p>
        {lines.length === 0 ? (
          <p>{i18n._('tracking.undo-no-stock')}</p>
        ) : (
          <ul className="list-disc ps-4">
            {lines.map(({ messageId, name, count }, index) => (
              <li key={`${messageId}-${String(index)}`}>{i18n._(messageId, { name: isolateName(name), count })}</li>
            ))}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  );
}

function CarrierWord({ word }: { readonly word: string | null }): ReactNode {
  const { i18n } = useLingui();
  if (word === null) return null;
  return (
    <p className="text-sm [overflow-wrap:anywhere]">
      {i18n._('tracking.carrier-says')} <bdi className="font-medium">{word}</bdi>
    </p>
  );
}

function useCorrection({ scope, detail, onEnded }: ChosenEndProps, end: NonNullable<TrackingDetail['end']>) {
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
            if (closesEndDialog(error)) onEnded();
          },
        },
      );
    },
  };
}

type Ended = ChosenEndProps & { readonly end: NonNullable<TrackingDetail['end']> };

function CorrectionFields({
  detail,
  end,
  correction,
}: Pick<Ended, 'detail' | 'end'> & { readonly correction: ReturnType<typeof useCorrection> }): ReactNode {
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

function CorrectEndDialog(props: Ended): ReactNode {
  const { detail, end, finalFocus, onClose } = props;
  const { i18n } = useLingui();
  const correction = useCorrection(props, end);
  const { contradiction, isPending, isIncomplete, send } = correction;
  const mayGoOn = contradiction === null || contradiction.mayReverse;
  const label = i18n._(contradiction === null ? 'tracking.correct-save' : 'tracking.correct-undo-save');
  const submit = { label, destructive: contradiction !== null, pending: isPending, onSubmit: send };
  return (
    <Modal
      testId="tracking-correct-end"
      finalFocus={finalFocus}
      title={i18n._('tracking.correct-title')}
      description={i18n._('tracking.correct-body', { number: isolateLtr(numberOf(detail)) })}
      closeLabel={i18n._('tracking.go-back')}
      {...(mayGoOn ? { submit } : {})}
      onClose={onClose}
    >
      <CarrierWord word={detail.rawTrackingStatus} />
      <CorrectionFields detail={detail} end={end} correction={correction} />
      <CountedSinceList counted={end.countedSince} />
      {contradiction !== null && <Undone contradiction={contradiction} />}
      <Missing isShown={isIncomplete} />
    </Modal>
  );
}

export function EndDialog({ heading, ...props }: EndDialogProps): ReactNode {
  const { end } = props.detail;
  const { finalFocus, markEnded } = useFocusOnceEnded(heading);
  const chosen = {
    ...props,
    finalFocus,
    onEnded: () => {
      markEnded();
      props.onClose();
    },
  };
  return end === null ? <MarkLostDialog {...chosen} /> : <CorrectEndDialog {...chosen} end={end} />;
}
