import { ListSearch, ListToolbar, LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { MEMBER_SEARCH_MAX_LENGTH, type MemberTab } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Button, Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { TeamMemberCountsDto } from '../dto';
import { ROLES_TAB_PATH } from '../constants';
import { tabsOf } from '../member-view-model';

const NO_COUNTS: TeamMemberCountsDto = { all: 0, active: 0, pending: 0, inactive: 0 };

interface MembersToolbarProps {
  readonly tab: MemberTab;
  readonly counts: TeamMemberCountsDto | undefined;
  readonly search: string;
  readonly onTab: (tab: MemberTab) => void;
  readonly onSearch: (search: string) => void;
  /** Shows the link to Roles & Permissions, to holders of the roles view key. */
  readonly canViewRoles: boolean;
}

/** The status tabs with their counts, the search by name or email, and the way to Roles & Permissions. */
export function MembersToolbar(props: MembersToolbarProps): ReactNode {
  const { tab, counts, search, onTab, onSearch } = props;
  const { i18n } = useLingui();
  return (
    <div className="grid gap-3">
      <Tabs
        className="min-w-0"
        value={tab}
        onValueChange={(next) => {
          onTab(next as MemberTab);
        }}
      >
        <TabsList className="cod-team-tabs">
          {tabsOf(counts ?? NO_COUNTS).map((view) => (
            <TabsTrigger key={view.tab} value={view.tab}>
              {i18n._(view.labelId)} <LtrRun>{`(${String(view.count)})`}</LtrRun>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <ListToolbar>
        <ListSearch
          label={i18n._('team.search')}
          maxLength={MEMBER_SEARCH_MAX_LENGTH}
          value={search}
          onChange={(event) => {
            onSearch(event.target.value);
          }}
        />
        {props.canViewRoles && (
          <Button variant="outline" render={<Link to={ROLES_TAB_PATH} />}>
            {i18n._('team.nav-roles')}
          </Button>
        )}
      </ListToolbar>
    </div>
  );
}
