import { LtrRun, PhoneDetails } from '@cod/plugin-merchant-shell/shell-api';
import { formatAmount } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useLocalFormat,
} from '@vendure/dashboard';
import type { ComponentType, ReactNode } from 'react';
import type { RoleOptionDto, TeamMemberDto } from '../dto';
import { EMPTY_VALUE } from '../constants';
import { listOf, memberRoleLabel, storesTextOf, useUiLanguage } from '../labels';
import {
  COLUMN_LABEL_IDS,
  columnsFor,
  displayNameOf,
  type MemberColumn,
  type StatusView,
  statusOf,
  storeAccessOf,
} from '../member-view-model';
import { MemberRowActions, type MemberRowHandlers } from './member-row-actions';

/** Hidden on a phone, so the name, the status and the actions fit without a sideways scroll. */
const WIDE_ONLY = 'hidden md:table-cell';
const WIDE_ONLY_COLUMNS: ReadonlySet<MemberColumn> = new Set(['roles', 'orders', 'stores', 'joined']);
/** An email reads left to right in Arabic too; the stock stylesheet ignores `dir`, so the style says it. */
const LTR_BLOCK = { direction: 'ltr', unicodeBidi: 'isolate' } as const;
/** A long status ("Invitation expired") wraps inside its badge instead of widening the table past a phone. */
const WRAPPING_BADGE = 'h-auto whitespace-normal text-center';

const BADGE_OF_TONE: Readonly<Record<StatusView['tone'], 'primary' | 'default' | 'destructive' | 'outline'>> = {
  active: 'primary',
  pending: 'default',
  expired: 'destructive',
  inactive: 'outline',
};

interface MembersTableProps extends MemberRowHandlers {
  readonly members: readonly TeamMemberDto[];
  readonly held: ReadonlySet<string>;
  readonly canPaySalaries: boolean;
  readonly roleOptions: readonly RoleOptionDto[];
}

type CellProps = MembersTableProps & { readonly member: TeamMemberDto };

/**
 * The name (wrapped between words, and inside a long one rather than push the table past a phone; an invitee with no
 * name yet shows the email in its place) and the email (cut short with an ellipsis, in full on hover and in the
 * member's details); on a phone, the roles and store access under them, whose own columns are hidden there.
 */
function EmployeeCell(props: CellProps): ReactNode {
  const { member } = props;
  return (
    <span className="grid max-w-48 gap-0.5 [overflow-wrap:anywhere] sm:max-w-64 lg:max-w-none">
      {member.name === null ? (
        <span title={member.email} style={LTR_BLOCK} className="truncate font-medium rtl:text-end">
          {member.email}
        </span>
      ) : (
        <span className="font-medium">{displayNameOf(member)}</span>
      )}
      {member.name !== null && (
        <span title={member.email} style={LTR_BLOCK} className="text-muted-foreground truncate text-xs rtl:text-end">
          {member.email}
        </span>
      )}
      <PhoneDetails>
        <span>
          <RolesCell {...props} />
        </span>
        <span>
          <StoresCell {...props} />
        </span>
      </PhoneDetails>
    </span>
  );
}

function RolesCell({ member, roleOptions }: CellProps): ReactNode {
  const language = useUiLanguage();
  const labels = member.roles.map((role) => memberRoleLabel(role, roleOptions, language));
  return labels.length === 0 ? EMPTY_VALUE : listOf(labels, language);
}

function SalaryCell({ member }: CellProps): ReactNode {
  const language = useUiLanguage();
  return member.baseSalary === null ? EMPTY_VALUE : <LtrRun>{formatAmount(member.baseSalary, language)}</LtrRun>;
}

function StatusCell({ member }: CellProps): ReactNode {
  const { i18n } = useLingui();
  const status = statusOf(member);
  return (
    <Badge variant={BADGE_OF_TONE[status.tone]} className={WRAPPING_BADGE}>
      {i18n._(status.labelId)}
    </Badge>
  );
}

function OrdersCell({ member }: CellProps): ReactNode {
  return <LtrRun>{member.ordersCount}</LtrRun>;
}

function StoresCell({ member }: CellProps): ReactNode {
  const { i18n } = useLingui();
  const language = useUiLanguage();
  return storesTextOf(storeAccessOf(member), language, (id) => i18n._(id));
}

function JoinedCell({ member }: CellProps): ReactNode {
  const { formatDate } = useLocalFormat();
  if (member.joinedAt === null) return EMPTY_VALUE;
  return <span className="whitespace-nowrap">{formatDate(member.joinedAt, { dateStyle: 'medium' })}</span>;
}

function ActionsCell({ member, held, canPaySalaries, onAction, onPay }: CellProps): ReactNode {
  return <MemberRowActions {...{ member, held, canPaySalaries, onAction, onPay }} />;
}

const CELLS: Readonly<Record<MemberColumn, ComponentType<CellProps>>> = {
  employee: EmployeeCell,
  roles: RolesCell,
  salary: SalaryCell,
  status: StatusCell,
  orders: OrdersCell,
  stores: StoresCell,
  joined: JoinedCell,
  actions: ActionsCell,
};

function columnClass(column: MemberColumn): string {
  const visibility = WIDE_ONLY_COLUMNS.has(column) ? WIDE_ONLY : '';
  return `${visibility} ${column === 'actions' ? 'text-end' : 'text-start'}`;
}

function HeaderRow({ columns }: { readonly columns: readonly MemberColumn[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TableRow>
      {columns.map((column) => (
        <TableHead key={column} className={columnClass(column)}>
          <span className={column === 'actions' ? 'sr-only' : undefined}>{i18n._(COLUMN_LABEL_IDS[column])}</span>
        </TableHead>
      ))}
    </TableRow>
  );
}

/** The members of the current tab; the columns and actions shown follow what the server says the caller holds. */
export function MembersTable(props: MembersTableProps): ReactNode {
  const columns = columnsFor(props.held);
  return (
    <Table>
      <TableHeader>
        <HeaderRow columns={columns} />
      </TableHeader>
      <TableBody>
        {props.members.map((member) => (
          <TableRow key={member.id} data-member-id={member.id}>
            {columns.map((column) => {
              const Cell = CELLS[column];
              return (
                <TableCell key={column} className={`${columnClass(column)} whitespace-normal`}>
                  <Cell {...props} member={member} />
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
