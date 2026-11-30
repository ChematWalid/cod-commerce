import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { MEMBER_SEARCH_MAX_LENGTH, type MemberTab } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Input, Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { TeamMemberCountsDto } from '../dto';
import { tabsOf } from '../member-view-model';

const NO_COUNTS: TeamMemberCountsDto = { all: 0, active: 0, pending: 0, inactive: 0 };

interface MembersToolbarProps {
  readonly tab: MemberTab;
  readonly counts: TeamMemberCountsDto | undefined;
  readonly search: string;
  readonly onTab: (tab: MemberTab) => void;
  readonly onSearch: (search: string) => void;
}

/** The status tabs with their counts, and the search by name or email. */
export function MembersToolbar({ tab, counts, search, onTab, onSearch }: MembersToolbarProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Tabs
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
      <Input
        type="search"
        className="w-full sm:w-64"
        aria-label={i18n._('team.search')}
        placeholder={i18n._('team.search')}
        maxLength={MEMBER_SEARCH_MAX_LENGTH}
        value={search}
        onChange={(event) => {
          onSearch(event.target.value);
        }}
      />
    </div>
  );
}
