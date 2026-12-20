import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { nameOf } from '../model/view';

/** Who the row is: the name (or the phone when a ban made the row before any order), the phone beneath, Blocked only when it is. */
export function CustomerIdentity(props: {
  readonly name: string | null;
  readonly phone: string;
  readonly isBanned: boolean;
}): ReactNode {
  const { i18n } = useLingui();
  const name = nameOf(props.name);
  return (
    <span className="grid gap-1 [overflow-wrap:anywhere]">
      <span className="font-medium">{name === null ? <LtrRun>{props.phone}</LtrRun> : <bdi>{name}</bdi>}</span>
      {name !== null && (
        <span className="text-muted-foreground text-xs">
          <LtrRun>{props.phone}</LtrRun>
        </span>
      )}
      {props.isBanned && (
        <Badge variant="destructive" className="w-fit">
          {i18n._('customers.badge-blocked')}
        </Badge>
      )}
    </span>
  );
}
