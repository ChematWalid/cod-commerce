import type { ReactNode } from 'react';
import type { TabProps } from './finance-screen';
import { Outlook } from './outlook';

export function WalletsTab({ scope, access, search, change }: TabProps): ReactNode {
  return <>{access.seesOutlook && <Outlook scope={scope} search={search} change={change} />}</>;
}
