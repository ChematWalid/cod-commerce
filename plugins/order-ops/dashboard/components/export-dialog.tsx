import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  IMPORT_FORMATS,
  ORDER_EXPORT_SCOPES,
  ORDER_EXPORT_TEMPLATE_IDS,
  type OrderExportView,
  type OrderListQuery,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { EXPORT_DIALOG_TEST_ID, EXPORT_DOWNLOAD_TEST_ID } from '../constants';
import { useOrderExport } from '../hooks/use-order-export';
import { errorMessageIdOf } from '../model/api-error';
import { DEFAULT_EXPORT_CHOICE, type ExportChoice, isExportPending } from '../model/order-export';
import { ActionDialog } from './action-dialog';
import { type Choice, ChoiceField } from './filter-fields';
import { DialogError } from './form-fields';

interface ExportDialogProps {
  readonly scope: StoreScope | null;
  readonly storeName: string;
  readonly query: OrderListQuery;
  /** The ids of the rows the page shows: "This page" exports these. */
  readonly pageIds: readonly string[];
  readonly onClose: () => void;
}

const SCOPE_LABEL_IDS: Readonly<Record<ExportChoice['scope'], string>> = {
  all: 'order-ops.export-scope-all',
  page: 'order-ops.export-scope-page',
};
const TEMPLATE_LABEL_IDS: Readonly<Record<ExportChoice['template'], string>> = {
  everything: 'order-ops.export-template-everything',
  'delivery-sheet': 'order-ops.export-template-delivery',
  accounting: 'order-ops.export-template-accounting',
};
const FORMAT_LABEL_IDS: Readonly<Record<ExportChoice['format'], string>> = {
  xlsx: 'order-ops.export-format-xlsx',
  csv: 'order-ops.export-format-csv',
};

/** The choices of one export option, worded from their catalogue ids. */
function choicesOf<V extends string>(
  values: readonly V[],
  ids: Readonly<Record<V, string>>,
  text: (id: string) => string,
): readonly Choice<V>[] {
  return values.map((value) => ({ value, label: text(ids[value]) }));
}

/** Where an export stands: being written (with a live announcement), failed, or ready to download. */
function ExportStatus({ view, gaveUp }: { readonly view: OrderExportView; readonly gaveUp: boolean }): ReactNode {
  const { i18n } = useLingui();
  if (view.status === 'done' && view.downloadUrl !== null) {
    return (
      <Button
        nativeButton={false}
        data-testid={EXPORT_DOWNLOAD_TEST_ID}
        render={<a href={view.downloadUrl} download />}
      >
        {i18n._('order-ops.export-download', { count: view.rowCount })}
      </Button>
    );
  }
  const messageId =
    view.status === 'failed'
      ? 'order-ops.export-failed'
      : gaveUp
        ? 'order-ops.export-slow'
        : 'order-ops.export-working';
  return (
    <p
      role={view.status === 'failed' ? 'alert' : 'status'}
      aria-busy={isExportPending(view.status) && !gaveUp}
      className="text-sm"
    >
      {i18n._(messageId)}
    </p>
  );
}

interface ExportFieldsProps {
  readonly choice: ExportChoice;
  readonly onChange: (choice: ExportChoice) => void;
}

/** What to export: how much of the list, the layout and the file type. */
function ExportFields({ choice, onChange }: ExportFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const text = (id: string): string => i18n._(id);
  return (
    <>
      <ChoiceField
        label={i18n._('order-ops.export-scope')}
        value={choice.scope}
        choices={choicesOf(ORDER_EXPORT_SCOPES, SCOPE_LABEL_IDS, text)}
        onChange={(scope) => {
          if (scope !== undefined) onChange({ ...choice, scope });
        }}
      />
      <ChoiceField
        label={i18n._('order-ops.export-template')}
        value={choice.template}
        choices={choicesOf(ORDER_EXPORT_TEMPLATE_IDS, TEMPLATE_LABEL_IDS, text)}
        onChange={(template) => {
          if (template !== undefined) onChange({ ...choice, template });
        }}
      />
      <ChoiceField
        label={i18n._('order-ops.export-format')}
        value={choice.format}
        choices={choicesOf(IMPORT_FORMATS, FORMAT_LABEL_IDS, text)}
        onChange={(format) => {
          if (format !== undefined) onChange({ ...choice, format });
        }}
      />
      {choice.format === 'csv' && choice.template !== 'accounting' && (
        <p className="text-muted-foreground text-sm">{i18n._('order-ops.export-csv-phones')}</p>
      )}
    </>
  );
}

/**
 * Exports the store's orders to a spreadsheet: the whole filtered list or this page, a layout (everything, delivery
 * sheet for the courier, accounting) and a format. A small export answers at once; a large one is written in the
 * background and the dialog follows it to its download link.
 */
export function ExportDialog({ scope, storeName, query, pageIds, onClose }: ExportDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [choice, setChoice] = useState<ExportChoice>(DEFAULT_EXPORT_CHOICE);
  const { start, current, gaveUp } = useOrderExport(scope);
  const writing = current !== undefined && isExportPending(current.status) && !gaveUp;
  return (
    <ActionDialog
      testId={EXPORT_DIALOG_TEST_ID}
      title={i18n._('order-ops.export-title')}
      description={i18n._('order-ops.export-store', { store: storeName })}
      closeLabel={i18n._('order-ops.export-close')}
      submit={{
        label: i18n._('order-ops.export-start'),
        disabled: writing,
        pending: start.isPending,
        onSubmit: () => {
          start.mutate({ query, choice, pageIds });
        },
      }}
      onClose={onClose}
    >
      <ExportFields choice={choice} onChange={setChoice} />
      {start.isError && <DialogError messageId={errorMessageIdOf(start.error)} />}
      {current !== undefined && <ExportStatus view={current} gaveUp={gaveUp} />}
    </ActionDialog>
  );
}
