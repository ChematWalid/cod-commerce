import { useLingui } from '@lingui/react';
import { Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';

interface StateTabsProps<S extends string> {
  readonly labelId: string;
  readonly states: readonly S[];
  readonly labelIds: Readonly<Record<S, string>>;
  readonly shown: S;
  readonly onShow: (state: S | undefined) => void;
}

export function StateTabs<S extends string>(props: StateTabsProps<S>): ReactNode {
  const { i18n } = useLingui();
  const { labelId, states, labelIds, shown, onShow } = props;
  return (
    <Tabs
      value={shown}
      onValueChange={(next: string) => {
        onShow(states.find((state) => state === next));
      }}
    >
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._(labelId)} className="h-auto! w-max">
          {states.map((state) => (
            <TabsTrigger key={state} value={state} className="min-h-11">
              {i18n._(labelIds[state])}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}
