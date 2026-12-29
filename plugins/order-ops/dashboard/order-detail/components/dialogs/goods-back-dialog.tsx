import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ActionDialog } from '../../../components/action-dialog';
import { EXCHANGE_PREFILL_QUERY_KEY, GOODS_BACK_DIALOG_TEST_ID } from '../../constants';
import { openReturn, useReturnable } from '../../exchange-queries';
import type { OrderDetailDto } from '../../dto';
import { usePaidInFull } from '../../hooks/use-paid-in-full';
import { useOrderWrite } from '../../hooks/use-order-write';
import { chosenUnitsOf, type PickLine, type Picks } from '../../model/line-picks';
import { goodsBackLinesOf, goodsBackStatusId, picksOf } from '../../model/goods-back';
import { FocusOnOpen } from '../focus-on-open';
import { LinePicker } from '../line-picker';
import { PaidInFullQuestion } from '../paid-in-full';
import { CardError, CardSkeleton } from '../states';
import { OpenedReturn } from './opened-return';

interface GoodsBackDialogProps {
  readonly scope: StoreScope | null;
  readonly order: OrderDetailDto;
  readonly onRecordKept: () => void;
  readonly onClose: () => void;
}

/** The picks and the write that opens the return; a double press is one press, and a refusal reads the lines again. */
function useGoodsBack({ scope, order, onRecordKept }: GoodsBackDialogProps) {
  const { id: orderId } = order;
  const paid = usePaidInFull(scope, order, onRecordKept);
  const queryClient = useQueryClient();
  const returnable = useReturnable(scope, orderId, true);
  const lines: readonly PickLine[] = goodsBackLinesOf(returnable.data?.items ?? []);
  const [touched, setPicks] = useState<Picks | null>(null);
  const picks = picksOf(returnable.data, touched);
  const [refusalId, setRefusalId] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const items = chosenUnitsOf(lines, picks);
  const write = useOrderWrite({
    write: async () => {
      setRefusalId(null);
      setOpenedId((await openReturn(scope, orderId, items)).id);
    },
    doneId: 'order-ops.goods-back-opened',
    onDone: () => void queryClient.invalidateQueries({ queryKey: EXCHANGE_PREFILL_QUERY_KEY }),
    onRefused: (messageId) => {
      setRefusalId(messageId);
      void returnable.refetch();
    },
  });
  const asksPaid = paid.isAsked && returnable.data?.status === 'ok' && !returnable.data.takesAll;
  return { paid, asksPaid, returnable, lines, picks, setPicks, items, refusalId, openedId, write };
}

type GoodsBack = ReturnType<typeof useGoodsBack>;

/** Loading, a failed read, why nothing can come back, or the lines. */
function Body({ state }: { readonly state: GoodsBack }): ReactNode {
  const { i18n } = useLingui();
  const { returnable, write } = state;
  if (returnable.isError) return <CardError onRetry={() => void returnable.refetch()} />;
  if (returnable.data === undefined) return <CardSkeleton />;
  const statusId = goodsBackStatusId(returnable.data.status);
  if (statusId !== null && !write.isPending) {
    return <p className="text-sm text-pretty">{i18n._(statusId)}</p>;
  }
  if (state.asksPaid) return <PaidInFullQuestion paid={state.paid} />;
  if (returnable.data.takesAll) return <p className="text-sm text-pretty">{i18n._('order-ops.goods-back-all')}</p>;
  return (
    <FocusOnOpen label={i18n._('order-ops.exchange-returned-title')}>
      <div className="max-h-[45dvh] overflow-y-auto">
        <LinePicker
          labelId="order-ops.exchange-returned-title"
          lines={state.lines}
          picks={state.picks}
          disabled={write.isPending}
          onChange={state.setPicks}
        />
      </div>
    </FocusOnOpen>
  );
}

/** What the dialog's button does, and the sentence under the lines: why it waits, or what the server refused. */
function Messages({ state }: { readonly state: GoodsBack }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {state.returnable.data?.status === 'ok' && !state.asksPaid && state.items.length === 0 && (
        <p role="status" className="text-muted-foreground text-sm">
          {i18n._('order-ops.exchange-block-returned')}
        </p>
      )}
      {state.refusalId !== null && (
        <p role="alert" className="text-destructive text-sm text-pretty">
          {i18n._(state.refusalId)}
        </p>
      )}
    </>
  );
}

/** "Goods are coming back" (D5323): staff choose lines and quantities of a delivered order and a return opens. */
export function GoodsBackDialog(props: GoodsBackDialogProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(props.scope);
  const state = useGoodsBack(props);
  const { openedId, items, write } = state;
  const open = {
    label: i18n._('order-ops.goods-back-submit'),
    disabled: items.length === 0 || state.returnable.data?.status !== 'ok',
    pending: write.isPending,
    onSubmit: () => {
      write.mutate();
    },
  };
  const sayYes = {
    label: i18n._('order-ops.paid-in-full-yes'),
    disabled: false,
    pending: false,
    onSubmit: state.paid.yes,
  };
  const submit = state.asksPaid ? sayYes : open;
  return (
    <ActionDialog
      testId={GOODS_BACK_DIALOG_TEST_ID}
      title={i18n._('order-ops.action-open-return')}
      description={i18n._('order-ops.goods-back-note')}
      closeLabel={i18n._(openedId === null ? 'order-ops.cancel' : 'order-ops.goods-back-close')}
      submit={openedId === null ? submit : undefined}
      onClose={props.onClose}
    >
      {openedId === null ? (
        <>
          <Body state={state} />
          <Messages state={state} />
        </>
      ) : (
        <OpenedReturn returnId={openedId} held={held} />
      )}
    </ActionDialog>
  );
}
