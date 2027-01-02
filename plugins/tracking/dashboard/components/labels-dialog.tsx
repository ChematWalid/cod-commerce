import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import { type LabelJobView, PARCEL_ACTION_ERROR_CODES, TRACKING_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { usePolledJob } from '../hooks/use-polled-job';
import { codeMessageIdOf, errorMessageIdOf } from '../model/errors';
import { routeOf } from '../queries';
import { PollFailed } from './list-states';

interface LabelsDialogProps {
  readonly scope: StoreScope | null;
  readonly ids: readonly string[];
  readonly onClose: () => void;
}

type LabelsJob = ReturnType<typeof usePolledJob<LabelJobView>>;

/** The sentence for labels refused or failed, null while there is none. */
function refusalIdOf({ startError, current }: LabelsJob): string | null {
  if (startError !== null) return errorMessageIdOf(startError);
  return current?.status === 'failed' ? codeMessageIdOf(current.errorCode ?? undefined) : null;
}

/** That some carriers' labels are not in the PDF, and what to do when a login is the reason; nothing when none is. */
function SomeMissing({ code }: { readonly code: string | null }): ReactNode {
  const { i18n } = useLingui();
  if (code === null) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {i18n._('tracking.labels-some-missing')}
      {code === PARCEL_ACTION_ERROR_CODES.AUTH_FAILED && ` ${i18n._(codeMessageIdOf(code))}`}
    </p>
  );
}

/** Where the PDF stands, and its link (a popup opened after the answer would be blocked). */
function LabelsState({ job }: { readonly job: LabelsJob }): ReactNode {
  const { i18n } = useLingui();
  const url = job.current?.file?.url;
  if (url !== undefined) {
    return (
      <div className="grid gap-3">
        <SomeMissing code={job.current?.errorCode ?? null} />
        <Button className="min-h-11" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
          {i18n._('tracking.labels-open')}
        </Button>
      </div>
    );
  }
  if (job.pollFailed) return <PollFailed onRetry={job.retry} />;
  if (job.working) {
    return (
      <p role="status" className="text-sm">
        {i18n._('tracking.labels-working')}
      </p>
    );
  }
  const refusalId = refusalIdOf(job);
  if (refusalId === null) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {i18n._(refusalId)}
    </p>
  );
}

/** Has one PDF of the labels made. */
export function LabelsDialog({ scope, ids, onClose }: LabelsDialogProps): ReactNode {
  const { i18n } = useLingui();
  const job = usePolledJob<LabelJobView>(scope, 'labels', (id) => routeOf(TRACKING_ROUTES.labelJob, id));
  const make = () => {
    job.start({ path: TRACKING_ROUTES.labels, method: 'POST', body: { ids: [...ids] } });
  };
  const isOffered = job.current?.status !== 'done' && !job.pollFailed;
  return (
    <Modal
      title={i18n._('tracking.labels-title')}
      description={i18n._('tracking.labels-body', { count: ids.length })}
      closeLabel={i18n._('tracking.close')}
      submit={
        isOffered
          ? { label: i18n._('tracking.labels-make'), pending: job.working, background: true, onSubmit: make }
          : undefined
      }
      onClose={onClose}
    >
      <LabelsState job={job} />
    </Modal>
  );
}
