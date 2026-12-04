import { PhoneDetails, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { STATUS_ROW_TEST_ID } from '../constants';
import type { CustomStatusDto } from '../dto';
import { useSettingsWrite } from '../hooks/use-settings-write';
import { setCustomStatusActive } from '../queries';
import { ColorName } from './color-fields';
import { RowButton } from './form-fields';

/** Hidden on a phone, where the row's facts stack under its name instead (issue 489: drop columns, then stack). */
const WIDE_ONLY = 'hidden md:table-cell';

/** The catalogue id of each kind's short name in the table. */
const KIND_NAME_IDS: Readonly<Record<string, string>> = {
  order: 'order-ops.kind-order',
  label: 'order-ops.kind-label',
};
const kindNameIdOf = (kind: string): string => KIND_NAME_IDS[kind] ?? 'order-ops.kind-order';

interface StatusTableProps {
  readonly scope: StoreScope | null;
  readonly statuses: readonly CustomStatusDto[];
  readonly canEdit: boolean;
  readonly onEdit: (status: CustomStatusDto) => void;
}

function HeaderRow({ canEdit }: { readonly canEdit: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      <TableHead className="text-start">{i18n._('order-ops.column-name')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('order-ops.column-color')}</TableHead>
      <TableHead className={`${WIDE_ONLY} text-start`}>{i18n._('order-ops.column-kind')}</TableHead>
      <TableHead className="text-start">{i18n._('order-ops.column-active')}</TableHead>
      {canEdit && (
        <TableHead className="text-end">
          <span className="sr-only">{i18n._('order-ops.column-actions')}</span>
        </TableHead>
      )}
    </TableRow>
  );
}

function ActiveSwitch({ scope, status, canEdit }: Omit<StatusTableProps, 'statuses' | 'onEdit'> & RowProps) {
  const { i18n } = useLingui();
  const toggle = useSettingsWrite({
    write: (isActive: boolean) => setCustomStatusActive(scope, status.id, isActive),
    doneId: 'order-ops.status-saved',
  });
  return (
    <Switch
      aria-label={i18n._('order-ops.active-of', { name: status.name })}
      checked={toggle.isPending ? toggle.variables : status.isActive}
      disabled={!canEdit || toggle.isPending}
      onCheckedChange={(on) => {
        toggle.mutate(on);
      }}
    />
  );
}

interface RowProps {
  readonly status: CustomStatusDto;
}

function StatusRow({ status, ...props }: Omit<StatusTableProps, 'statuses'> & RowProps): ReactNode {
  const { i18n } = useLingui();
  const kindName = i18n._(kindNameIdOf(status.kind));
  return (
    <TableRow data-testid={STATUS_ROW_TEST_ID} data-status-id={status.id}>
      <TableCell className="break-words whitespace-normal">
        <span className={status.isActive ? 'font-medium' : 'text-muted-foreground font-medium'}>{status.name}</span>
        {status.description !== '' && <p className="text-muted-foreground text-xs">{status.description}</p>}
        <PhoneDetails>
          <ColorName value={status.color} />
          {kindName}
        </PhoneDetails>
      </TableCell>
      <TableCell className={WIDE_ONLY}>
        <ColorName value={status.color} />
      </TableCell>
      <TableCell className={WIDE_ONLY}>{kindName}</TableCell>
      <TableCell>
        <ActiveSwitch status={status} {...props} />
      </TableCell>
      {props.canEdit && (
        <TableCell className="text-end">
          <RowButton
            labelId="order-ops.edit"
            namedLabelId="order-ops.edit-of"
            name={status.name}
            onClick={() => {
              props.onEdit(status);
            }}
          />
        </TableCell>
      )}
    </TableRow>
  );
}

/** The business's custom statuses: name and description, colour, kind, active, and Edit for an editor. */
export function StatusTable({ statuses, ...props }: StatusTableProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Table aria-label={i18n._('order-ops.statuses-title')}>
      <TableHeader>
        <HeaderRow canEdit={props.canEdit} />
      </TableHeader>
      <TableBody>
        {statuses.map((status) => (
          <StatusRow key={status.id} status={status} {...props} />
        ))}
      </TableBody>
    </Table>
  );
}
