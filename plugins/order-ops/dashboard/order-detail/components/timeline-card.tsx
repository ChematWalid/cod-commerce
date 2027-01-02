import { Arrow, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ORDER_TIMELINE_TEST_ID } from '../constants';
import type { OrderDetailDto, OrderTimelineDto, StatusStageDto } from '../dto';
import { useOrderTimeline } from '../queries';
import { durationPartsOf } from '../model/duration';
import { formatDateTime } from '../model/format';
import { pillOf, STATUS_PILLS } from '../model/pills';
import { type TimelineRow, timelineRowsOf } from '../model/timeline';
import { Count, ModelPill, Money } from './atoms';
import { CardEmpty, CardError, CardSkeleton, SwitchingNotice } from './states';

/** A stage's length as its two largest units; under a minute reads "less than a minute". */
function Duration({ ms }: { readonly ms: number }): ReactNode {
  const { i18n } = useLingui();
  const parts = durationPartsOf(ms);
  if (parts.length === 0) return <>{i18n._('order-ops.duration-under-minute')}</>;
  return (
    <>
      {parts.map((part, index) => (
        <span key={part.unitId}>
          {index > 0 && ' '}
          <Count value={part.count} /> {i18n._(part.unitId)}
        </span>
      ))}
    </>
  );
}

function Stages({ stages }: { readonly stages: readonly StatusStageDto[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <section aria-labelledby="order-detail-stages-title" className="grid gap-2">
      <h3 id="order-detail-stages-title" className="text-sm font-medium text-balance">
        {i18n._('order-ops.detail-stages-title')}
      </h3>
      <ol className="grid gap-2">
        {stages.map((stage, index) => (
          <li key={stage.date} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <ModelPill pill={pillOf(STATUS_PILLS, stage.status)} />
            <span className="text-muted-foreground">
              <Duration ms={stage.duration} />
              {index === stages.length - 1 && ` · ${i18n._('order-ops.detail-stage-now')}`}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** When it happened and who did it, when the page knows their name. */
function RowMeta({ at, actor }: { readonly at: string; readonly actor: string | undefined }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="text-muted-foreground text-xs">
      {formatDateTime(at, i18n.locale)}
      {actor !== undefined && (
        <>
          {' · '}
          <bdi>{actor}</bdi>
        </>
      )}
    </span>
  );
}

function OtherOrderLink({ orderId }: { readonly orderId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link
      to={COD_ORDER_ROUTES.detail}
      params={{ orderId }}
      className="inline-flex min-h-11 w-fit items-center text-sm underline"
    >
      {i18n._('order-ops.exchange-view-other')}
    </Link>
  );
}

function SaidAtCounts({ said }: { readonly said: TimelineRow['atLastCount'] }): ReactNode {
  const { i18n } = useLingui();
  return said.map(({ id, values }, index) => (
    <span key={`${id}-${String(index)}`} className="text-muted-foreground text-xs">
      {i18n._(id, values)}
    </span>
  ));
}

function EventRow({
  row,
  people,
}: {
  readonly row: TimelineRow;
  readonly people: OrderDetailDto['people'];
}): ReactNode {
  const { i18n } = useLingui();
  const actor = people.find((person) => person.id === row.actorId)?.name;
  return (
    <li className="border-border grid gap-1 border-s ps-3">
      <span className="text-sm font-medium">{i18n._(row.kindId)}</span>
      {row.to !== null && (
        <span className="flex flex-wrap items-center gap-1.5 text-sm">
          {row.from !== null && <ModelPill pill={pillOf(STATUS_PILLS, row.from)} />}
          {row.from !== null && <Arrow />}
          <ModelPill pill={pillOf(STATUS_PILLS, row.to)} />
        </span>
      )}
      {row.fieldIds.length > 0 && (
        <span className="text-muted-foreground text-xs">{row.fieldIds.map((id) => i18n._(id)).join(' · ')}</span>
      )}
      <SaidAtCounts said={row.atLastCount} />
      {row.note !== null && (
        <p dir="auto" className="text-sm break-words whitespace-pre-line">
          {row.note}
        </p>
      )}
      {row.total !== null && (
        <span className="flex flex-wrap items-center gap-1.5 text-sm">
          <Money amount={row.total.before} />
          <Arrow />
          <Money amount={row.total.after} />
        </span>
      )}
      {row.otherOrderId !== null && <OtherOrderLink orderId={row.otherOrderId} />}
      <RowMeta at={row.at} actor={actor} />
    </li>
  );
}

function TimelineBody({
  timeline,
  people,
}: {
  readonly timeline: OrderTimelineDto;
  readonly people: OrderDetailDto['people'];
}) {
  const rows = timelineRowsOf(timeline);
  if (rows.length === 0 && timeline.statusHistory.length === 0)
    return <CardEmpty messageId="order-ops.detail-timeline-empty" />;
  return (
    <div className="grid gap-4" data-testid={ORDER_TIMELINE_TEST_ID}>
      {timeline.statusHistory.length > 0 && <Stages stages={timeline.statusHistory} />}
      {rows.length === 0 ? (
        <CardEmpty messageId="order-ops.detail-timeline-empty" />
      ) : (
        <ol className="grid gap-3">
          {rows.map((row) => (
            <EventRow key={row.key} row={row} people={people} />
          ))}
        </ol>
      )}
    </div>
  );
}

interface TimelineCardProps {
  readonly scope: StoreScope | null;
  readonly order: OrderDetailDto;
}

/** How long the order spent in each status, and what happened to it (status moves, edits), newest first. */
export function TimelineCard({ scope, order }: TimelineCardProps): ReactNode {
  const timeline = useOrderTimeline(scope, order.id);
  if (scope === null) return <SwitchingNotice />;
  if (timeline.isError && timeline.data === undefined) {
    return (
      <CardError
        onRetry={() => {
          void timeline.refetch();
        }}
      />
    );
  }
  if (timeline.data === undefined) return <CardSkeleton />;
  return <TimelineBody timeline={timeline.data} people={order.people} />;
}
