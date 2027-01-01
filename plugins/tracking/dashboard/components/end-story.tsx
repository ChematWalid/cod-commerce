import type { CorrectedParcelEnd, TrackingDetail } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { goneSince } from '../model/parcel-view';
import { STATUS_STYLES } from '../model/statuses';
import { Day, When } from './atoms';
import { CountedSinceList } from './counted-since-list';

export function EndNotice({ detail: { end } }: { readonly detail: TrackingDetail }): ReactNode {
  const { i18n } = useLingui();
  if (end === null) return null;
  return (
    <>
      {end.isDisputed && (
        <Alert variant="destructive" data-testid="tracking-disputed">
          <AlertDescription>{i18n._('tracking.disputed-hint')}</AlertDescription>
        </Alert>
      )}
      {end.isRefusedPartReported && (
        <p className="text-sm" data-testid="tracking-refused-part">
          {i18n._('tracking.refused-part-reported')}
        </p>
      )}
      {end.reason !== null && (
        <p className="text-sm [overflow-wrap:anywhere]">
          {i18n._('tracking.lost-because')} <bdi>{end.reason}</bdi>
        </p>
      )}
      {end.correctableFrom !== null && (
        <p className="text-muted-foreground text-sm" data-testid="tracking-correctable-from">
          {i18n._('tracking.correctable-from')} <Day day={end.correctableFrom} />.
        </p>
      )}
    </>
  );
}

export function RepeatedEndNotice({
  detail: { isEndRepeated },
}: {
  readonly detail: Pick<TrackingDetail, 'isEndRepeated'>;
}): ReactNode {
  const { i18n } = useLingui();
  if (!isEndRepeated) return null;
  return (
    <Alert variant="destructive" data-testid="tracking-end-repeated">
      <AlertDescription>{i18n._('tracking.end-repeated-hint')}</AlertDescription>
    </Alert>
  );
}

export function GoneNotice({ detail }: { readonly detail: TrackingDetail }): ReactNode {
  const { i18n } = useLingui();
  if (goneSince(detail) === null) return null;
  return (
    <Alert variant="destructive" data-testid="tracking-gone">
      <AlertDescription>{i18n._('tracking.gone-hint')}</AlertDescription>
    </Alert>
  );
}

const labelIdOf = (to: CorrectedParcelEnd): string =>
  to === 'on_the_way' ? 'tracking.correct-on-the-way' : STATUS_STYLES[to].labelId;

export function CorrectionList({ corrections }: Pick<TrackingDetail, 'corrections'>): ReactNode {
  const { i18n } = useLingui();
  if (corrections.length === 0) return null;
  return (
    <section aria-label={i18n._('tracking.corrections')} className="grid gap-2 border-b pb-3">
      <h3 className="text-sm font-medium">{i18n._('tracking.corrections')}</h3>
      <ul className="grid gap-3">
        {corrections.map(({ from, to, correctedAt, source, by, note, countedSince }) => (
          <li key={correctedAt} className="grid gap-1 text-sm">
            <span>
              {i18n._('tracking.corrected-from-to', {
                from: i18n._(STATUS_STYLES[from].labelId),
                to: i18n._(labelIdOf(to)),
              })}
            </span>
            {note !== null && <bdi className="[overflow-wrap:anywhere]">{note}</bdi>}
            <CountedSinceList counted={countedSince} />
            <span className="text-muted-foreground flex flex-wrap gap-2 text-xs">
              <When iso={correctedAt} />
              <bdi>{by ?? i18n._(source === 'carrier' ? 'tracking.source-carrier' : 'tracking.source-staff')}</bdi>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
