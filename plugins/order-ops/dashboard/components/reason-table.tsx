import { PhoneDetails } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { REASON_ROW_TEST_ID } from '../constants';
import type { CancelReasonDto } from '../dto';
import { ColorName } from './color-fields';
import { RowButton } from './form-fields';

/** Hidden on a phone, where the row's facts stack under its name instead (issue 489: drop columns, then stack). */
const WIDE_ONLY = 'hidden md:table-cell';

type ReasonAction = (reason: CancelReasonDto) => void;

interface ReasonTableProps {
  readonly reasons: readonly CancelReasonDto[];
  readonly canEdit: boolean;
  readonly onEdit: ReasonAction;
  readonly onArchive: ReasonAction;
}

function HeaderRow({ canEdit }: { readonly canEdit: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      <TableHead className="text-start">{i18n._('order-ops.column-name')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('order-ops.column-color')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('order-ops.column-note')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-end`}>{i18n._('order-ops.column-orders')}</TableHead>
      {canEdit && (
        <TableHead className="text-end">
          <span className="sr-only">{i18n._('order-ops.column-actions')}</span>
        </TableHead>
      )}
    </TableRow>
  );
}

function RowActions({
  reason,
  onEdit,
  onArchive,
}: Omit<ReasonTableProps, 'reasons' | 'canEdit'> & { reason: CancelReasonDto }) {
  if (reason.archived) return null;
  return (
    <span className="inline-flex flex-wrap justify-end gap-1">
      <RowButton
        labelId="order-ops.edit"
        namedLabelId="order-ops.edit-of"
        name={reason.name}
        onClick={() => {
          onEdit(reason);
        }}
      />
      <RowButton
        labelId="order-ops.archive"
        namedLabelId="order-ops.archive-of"
        name={reason.name}
        onClick={() => {
          onArchive(reason);
        }}
      />
    </span>
  );
}

function ReasonRow({ reason, canEdit, ...actions }: Omit<ReasonTableProps, 'reasons'> & { reason: CancelReasonDto }) {
  const { i18n } = useLingui();
  const noteId = reason.askForNote ? 'order-ops.asks-note' : 'order-ops.no-note';
  const count = reason.orderCount ?? 0;
  return (
    <TableRow data-testid={REASON_ROW_TEST_ID} data-reason-id={reason.id}>
      <TableCell className="break-words whitespace-normal">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {reason.name}
          {reason.archived && <Badge variant="outline">{i18n._('order-ops.archived')}</Badge>}
        </span>
        <PhoneDetails>
          <ColorName value={reason.color} />
          {i18n._(noteId)}
          <span>{i18n._('order-ops.order-count', { count })}</span>
        </PhoneDetails>
      </TableCell>
      <TableCell className={WIDE_ONLY}>
        <ColorName value={reason.color} />
      </TableCell>
      <TableCell className={WIDE_ONLY}>{i18n._(noteId)}</TableCell>
      <TableCell className={`${WIDE_ONLY} text-end tabular-nums`}>{count}</TableCell>
      {canEdit && (
        <TableCell className="text-end">
          <RowActions reason={reason} {...actions} />
        </TableCell>
      )}
    </TableRow>
  );
}

/** The cancel reasons: name, colour, whether they ask for a note, their order count, and Edit/Archive for an editor. */
export function ReasonTable({ reasons, ...props }: ReasonTableProps): ReactNode {
  return (
    <Table>
      <TableHeader>
        <HeaderRow canEdit={props.canEdit} />
      </TableHeader>
      <TableBody>
        {reasons.map((reason) => (
          <ReasonRow key={reason.id} reason={reason} {...props} />
        ))}
      </TableBody>
    </Table>
  );
}
