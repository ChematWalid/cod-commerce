import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Modal, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import {
  DELIVERY_EXPORT_TEMPLATE_IDS,
  type DeliveryExportTemplateId,
  IMPORT_FORMATS,
  type ImportFormat,
  type OrderExportView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { type ExportChoice, useDeliveryExport } from '../hooks/use-delivery-export';
import { errorMessageIdOf } from '../model/errors';
import type { TrackingSearch } from '../model/tracking-search';
import { PollFailed } from './list-states';

const TEMPLATE_LABEL_IDS: Readonly<Record<DeliveryExportTemplateId, string>> = {
  deliveries: 'tracking.export-deliveries',
  'follow-up': 'tracking.export-follow-up',
  'cash-reconciliation': 'tracking.export-cash',
};
const FORMAT_LABEL_IDS: Readonly<Record<ImportFormat, string>> = {
  xlsx: 'tracking.export-xlsx',
  csv: 'tracking.export-csv',
};

interface ExportDialogProps {
  readonly scope: StoreScope | null;
  readonly search: TrackingSearch;
  readonly pageIds: readonly string[];
  readonly onClose: () => void;
}

function ExportStatus({ view }: { readonly view: OrderExportView }): ReactNode {
  const { i18n } = useLingui();
  if (view.status === 'done' && view.downloadUrl !== null) {
    return (
      <Button className="min-h-11" nativeButton={false} render={<a href={view.downloadUrl} download />}>
        {i18n._('tracking.export-download', { count: view.rowCount })}
      </Button>
    );
  }
  return (
    <p role={view.status === 'failed' ? 'alert' : 'status'} className="text-sm">
      {i18n._(view.status === 'failed' ? 'tracking.export-failed' : 'tracking.export-working')}
    </p>
  );
}

function ExportFields({
  choice,
  onChange,
}: {
  readonly choice: ExportChoice;
  readonly onChange: (c: ExportChoice) => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-3">
      <SelectField
        label={i18n._('tracking.export-scope')}
        value={choice.scope}
        choices={[
          { value: 'all', label: i18n._('tracking.export-all') },
          { value: 'page', label: i18n._('tracking.export-page') },
        ]}
        onChange={(value) => {
          onChange({ ...choice, scope: value === 'page' ? 'page' : 'all' });
        }}
      />
      <SelectField
        label={i18n._('tracking.export-template')}
        value={choice.template}
        choices={DELIVERY_EXPORT_TEMPLATE_IDS.map((value) => ({ value, label: i18n._(TEMPLATE_LABEL_IDS[value]) }))}
        onChange={(value) => {
          onChange({ ...choice, template: DELIVERY_EXPORT_TEMPLATE_IDS.find((id) => id === value) ?? choice.template });
        }}
      />
      <SelectField
        label={i18n._('tracking.export-format')}
        value={choice.format}
        choices={IMPORT_FORMATS.map((value) => ({ value, label: i18n._(FORMAT_LABEL_IDS[value]) }))}
        onChange={(value) => {
          onChange({ ...choice, format: IMPORT_FORMATS.find((format) => format === value) ?? choice.format });
        }}
      />
    </div>
  );
}

/** Exports the parcels the page lists, or only this page, to a spreadsheet. */
export function ExportDialog({ scope, search, pageIds, onClose }: ExportDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [choice, setChoice] = useState<ExportChoice>({ scope: 'all', template: 'deliveries', format: 'xlsx' });
  const { current, working, startError, pollFailed, retry, run } = useDeliveryExport(scope);
  return (
    <Modal
      title={i18n._('tracking.export-title')}
      description={i18n._('tracking.export-body')}
      closeLabel={i18n._('tracking.close')}
      submit={{
        label: i18n._('tracking.export-start'),
        pending: working,
        background: true,
        onSubmit: () => {
          run(search, choice, pageIds);
        },
      }}
      onClose={onClose}
    >
      <ExportFields choice={choice} onChange={setChoice} />
      {startError !== null && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._(errorMessageIdOf(startError))}
        </p>
      )}
      {pollFailed && <PollFailed onRetry={retry} />}
      {current !== undefined && !pollFailed && <ExportStatus view={current} />}
    </Modal>
  );
}
